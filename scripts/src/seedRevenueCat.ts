import { createClient } from "@replit/revenuecat-sdk/client";
import {
  listProjects,
  createProject,
  listApps,
  createApp,
  listAppPublicApiKeys,
  listProducts,
  createProduct,
  listEntitlements,
  createEntitlement,
  attachProductsToEntitlement,
  listOfferings,
  createOffering,
  updateOffering,
  listPackages,
  createPackages,
  attachProductsToPackage,
  type App,
  type Product,
  type Project,
  type Entitlement,
  type Offering,
  type Package,
  type CreateProductData,
} from "@replit/revenuecat-sdk";

const SECRET_KEY = process.env.REVENUECAT_SECRET_KEY;
if (!SECRET_KEY) throw new Error("REVENUECAT_SECRET_KEY env var not set");

const client = createClient({
  baseUrl: "https://api.revenuecat.com/v2",
  headers: { Authorization: `Bearer ${SECRET_KEY}` },
});

const PROJECT_NAME     = "IbHub - A Rede do Vinho";
const IOS_APP_NAME     = "ibhub iOS";
const IOS_BUNDLE_ID    = "br.com.ibhub";
const ANDROID_APP_NAME = "ibhub Android";
const ANDROID_PKG      = "br.com.ibhub";

type PlanDef = {
  id: string;               // Supabase plan id / RevenueCat entitlement key
  displayName: string;
  entitlementDisplay: string;
  productId: string;
  packageKey: string;
  duration: "P1M";
  prices: { amount_micros: number; currency: string }[];
};

const PLANS: PlanDef[] = [
  {
    id: "premium",
    displayName: "ibhub Professional",
    entitlementDisplay: "Professional Access",
    productId: "ibhub_premium_monthly",
    packageKey: "ibhub_premium",
    duration: "P1M",
    prices: [{ amount_micros: 149990000, currency: "BRL" }],
  },
  {
    id: "exclusivo",
    displayName: "ibhub Exclusive",
    entitlementDisplay: "Exclusive Access",
    productId: "ibhub_exclusivo_monthly",
    packageKey: "ibhub_exclusivo",
    duration: "P1M",
    prices: [{ amount_micros: 374900000, currency: "BRL" }],
  },
  {
    id: "business",
    displayName: "ibhub Enterprise",
    entitlementDisplay: "Enterprise Access",
    productId: "ibhub_business_monthly",
    packageKey: "ibhub_business",
    duration: "P1M",
    prices: [{ amount_micros: 749900000, currency: "BRL" }],
  },
];

type TestStorePricesResponse = { object: string; prices: { amount_micros: number; currency: string }[] };

async function ensureProduct(
  projectId: string,
  targetApp: App,
  plan: PlanDef,
  isTestStore: boolean,
  existingProducts: Product[],
): Promise<Product> {
  const storeId = isTestStore ? plan.productId : (targetApp.type === "play_store" ? `${plan.productId}:monthly` : plan.productId);
  const existing = existingProducts.find(p => p.store_identifier === storeId && p.app_id === targetApp.id);
  if (existing) {
    console.log(`  [${plan.id}] product already exists (${targetApp.type}):`, existing.id);
    return existing;
  }
  const body: CreateProductData["body"] = {
    store_identifier: storeId,
    app_id: targetApp.id,
    type: "subscription",
    display_name: plan.displayName,
  };
  if (isTestStore) {
    body.subscription = { duration: plan.duration };
    body.title = plan.displayName;
  }
  const { data, error } = await createProduct({ client, path: { project_id: projectId }, body });
  if (error) throw new Error(`Failed to create product ${plan.productId}: ${JSON.stringify(error)}`);
  console.log(`  [${plan.id}] created product (${targetApp.type}):`, data.id);
  return data;
}

async function seedRevenueCat() {
  console.log("=== ibhub RevenueCat Seed ===\n");

  // ── Project ──────────────────────────────────────────────────────────────
  let project: Project;
  const { data: projects, error: listProjectsError } = await listProjects({ client, query: { limit: 20 } });
  if (listProjectsError) throw new Error("Failed to list projects");
  const existing = projects.items?.find(p => p.name === PROJECT_NAME);
  if (existing) {
    console.log("Project found:", existing.id);
    project = existing;
  } else {
    const { data, error } = await createProject({ client, body: { name: PROJECT_NAME } });
    if (error) throw new Error("Failed to create project");
    console.log("Project created:", data.id);
    project = data;
  }

  // ── Apps ─────────────────────────────────────────────────────────────────
  const { data: appsData, error: listAppsError } = await listApps({ client, path: { project_id: project.id }, query: { limit: 20 } });
  if (listAppsError || !appsData) throw new Error("Failed to list apps");

  let testStoreApp: App | undefined  = appsData.items.find(a => a.type === "test_store");
  let iosApp: App | undefined        = appsData.items.find(a => a.type === "app_store");
  let androidApp: App | undefined    = appsData.items.find(a => a.type === "play_store");

  if (!testStoreApp) throw new Error("No test_store app found — RevenueCat auto-creates one per project");
  console.log("Test store app:", testStoreApp.id);

  if (!iosApp) {
    const { data, error } = await createApp({
      client,
      path: { project_id: project.id },
      body: { name: IOS_APP_NAME, type: "app_store", app_store: { bundle_id: IOS_BUNDLE_ID } },
    });
    if (error) throw new Error(`Failed to create iOS app: ${JSON.stringify(error)}`);
    iosApp = data;
    console.log("iOS app created:", iosApp.id);
  } else {
    console.log("iOS app found:", iosApp.id);
  }

  if (!androidApp) {
    const { data, error } = await createApp({
      client,
      path: { project_id: project.id },
      body: { name: ANDROID_APP_NAME, type: "play_store", play_store: { package_name: ANDROID_PKG } },
    });
    if (error) throw new Error(`Failed to create Android app: ${JSON.stringify(error)}`);
    androidApp = data;
    console.log("Android app created:", androidApp.id);
  } else {
    console.log("Android app found:", androidApp.id);
  }

  // ── Products ─────────────────────────────────────────────────────────────
  const { data: existingProducts, error: listProductsError } = await listProducts({ client, path: { project_id: project.id }, query: { limit: 100 } });
  if (listProductsError) throw new Error("Failed to list products");
  const allProducts = existingProducts.items ?? [];

  const productMap: Record<string, { test: Product; ios: Product; android: Product }> = {};
  for (const plan of PLANS) {
    console.log(`\nCreating products for [${plan.id}]...`);
    const test    = await ensureProduct(project.id, testStoreApp, plan, true,  allProducts);
    const ios     = await ensureProduct(project.id, iosApp,        plan, false, allProducts);
    const android = await ensureProduct(project.id, androidApp,    plan, false, allProducts);
    productMap[plan.id] = { test, ios, android };

    // Add BRL test-store price
    const { error: priceError } = await client.post<TestStorePricesResponse>({
      url: "/projects/{project_id}/products/{product_id}/test_store_prices",
      path: { project_id: project.id, product_id: test.id },
      body: { prices: plan.prices },
    });
    if (priceError) {
      const e = priceError as { type?: string };
      if (e.type === "resource_already_exists") console.log(`  [${plan.id}] prices already set`);
      else console.warn(`  [${plan.id}] price warning:`, JSON.stringify(priceError));
    } else {
      console.log(`  [${plan.id}] prices added`);
    }
  }

  // ── Entitlements ─────────────────────────────────────────────────────────
  const { data: existingEntitlements, error: listEntitlementsError } = await listEntitlements({ client, path: { project_id: project.id }, query: { limit: 20 } });
  if (listEntitlementsError) throw new Error("Failed to list entitlements");

  const entitlementMap: Record<string, Entitlement> = {};
  for (const plan of PLANS) {
    console.log(`\nEnsuring entitlement [${plan.id}]...`);
    let ent = existingEntitlements.items?.find(e => e.lookup_key === plan.id);
    if (!ent) {
      const { data, error } = await createEntitlement({
        client,
        path: { project_id: project.id },
        body: { lookup_key: plan.id, display_name: plan.entitlementDisplay },
      });
      if (error) throw new Error(`Failed to create entitlement ${plan.id}: ${JSON.stringify(error)}`);
      ent = data;
      console.log(`  created:`, ent.id);
    } else {
      console.log(`  found:`, ent.id);
    }
    entitlementMap[plan.id] = ent;

    const prods = productMap[plan.id];
    const { error: attachError } = await attachProductsToEntitlement({
      client,
      path: { project_id: project.id, entitlement_id: ent.id },
      body: { product_ids: [prods.test.id, prods.ios.id, prods.android.id] },
    });
    if (attachError) {
      const e = attachError as { type?: string };
      if (e.type === "unprocessable_entity_error") console.log(`  products already attached`);
      else throw new Error(`Failed to attach products to entitlement ${plan.id}: ${JSON.stringify(attachError)}`);
    } else {
      console.log(`  products attached`);
    }
  }

  // ── Offering ──────────────────────────────────────────────────────────────
  console.log("\nEnsuring offering [default]...");
  const { data: existingOfferings, error: listOfferingsError } = await listOfferings({ client, path: { project_id: project.id }, query: { limit: 20 } });
  if (listOfferingsError) throw new Error("Failed to list offerings");

  let offering: Offering | undefined = existingOfferings.items?.find(o => o.lookup_key === "default");
  if (!offering) {
    const { data, error } = await createOffering({ client, path: { project_id: project.id }, body: { lookup_key: "default", display_name: "Default Offering" } });
    if (error) throw new Error(`Failed to create offering: ${JSON.stringify(error)}`);
    offering = data;
    console.log("  created:", offering.id);
  } else {
    console.log("  found:", offering.id);
  }
  if (!offering.is_current) {
    const { error } = await updateOffering({ client, path: { project_id: project.id, offering_id: offering.id }, body: { is_current: true } });
    if (error) throw new Error("Failed to set offering as current");
    console.log("  set as current");
  }

  // ── Packages ─────────────────────────────────────────────────────────────
  const { data: existingPackages, error: listPackagesError } = await listPackages({ client, path: { project_id: project.id, offering_id: offering.id }, query: { limit: 20 } });
  if (listPackagesError) throw new Error("Failed to list packages");

  for (const plan of PLANS) {
    console.log(`\nEnsuring package [${plan.packageKey}]...`);
    let pkg: Package | undefined = existingPackages.items?.find(p => p.lookup_key === plan.packageKey);
    if (!pkg) {
      const { data, error } = await createPackages({
        client,
        path: { project_id: project.id, offering_id: offering.id },
        body: { lookup_key: plan.packageKey, display_name: plan.displayName },
      });
      if (error) throw new Error(`Failed to create package ${plan.packageKey}: ${JSON.stringify(error)}`);
      pkg = data;
      console.log("  created:", pkg.id);
    } else {
      console.log("  found:", pkg.id);
    }

    const prods = productMap[plan.id];
    const { error: attachError } = await attachProductsToPackage({
      client,
      path: { project_id: project.id, package_id: pkg.id },
      body: {
        products: [
          { product_id: prods.test.id,    eligibility_criteria: "all" },
          { product_id: prods.ios.id,     eligibility_criteria: "all" },
          { product_id: prods.android.id, eligibility_criteria: "all" },
        ],
      },
    });
    if (attachError) {
      const e = attachError as { type?: string; message?: string };
      if (e.type === "unprocessable_entity_error") console.log("  products already attached to package");
      else throw new Error(`Failed to attach products to package ${plan.packageKey}: ${JSON.stringify(attachError)}`);
    } else {
      console.log("  products attached");
    }
  }

  // ── API Keys ──────────────────────────────────────────────────────────────
  console.log("\n=== Fetching Public API Keys ===");
  const getKeys = async (app: App, label: string) => {
    const { data, error } = await listAppPublicApiKeys({ client, path: { project_id: project.id, app_id: app.id } });
    if (error) throw new Error(`Failed to list API keys for ${label}`);
    return data?.items.map(k => k.key).join(", ") ?? "N/A";
  };

  const testKey     = await getKeys(testStoreApp, "Test Store");
  const iosKey      = await getKeys(iosApp, "iOS");
  const androidKey  = await getKeys(androidApp, "Android");

  console.log("\n====================");
  console.log("SETUP COMPLETE");
  console.log("Project ID:                 ", project.id);
  console.log("Test Store App ID:          ", testStoreApp.id);
  console.log("iOS App ID:                 ", iosApp.id);
  console.log("Android App ID:             ", androidApp.id);
  console.log("Entitlements:               ", PLANS.map(p => p.id).join(", "));
  console.log("EXPO_PUBLIC_REVENUECAT_TEST_API_KEY=    ", testKey);
  console.log("EXPO_PUBLIC_REVENUECAT_IOS_API_KEY=     ", iosKey);
  console.log("EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY= ", androidKey);
  console.log("REVENUECAT_PROJECT_ID=                  ", project.id);
  console.log("REVENUECAT_TEST_STORE_APP_ID=           ", testStoreApp.id);
  console.log("REVENUECAT_APPLE_APP_STORE_APP_ID=      ", iosApp.id);
  console.log("REVENUECAT_GOOGLE_PLAY_STORE_APP_ID=    ", androidApp.id);
  console.log("====================\n");
}

seedRevenueCat().catch((err) => { console.error(err); process.exit(1); });
