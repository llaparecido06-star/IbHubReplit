import { describe, expect, it } from "vitest";
import { resolveStoreKey } from "../lib/storeConfiguration";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { allowsExternalPurchase, androidPurchaseNotice } from "../lib/androidPurchasePolicy";

describe("store isolation in release builds", () => {
  const config = { preview:false, testKey:"test_fixture", iosKey:"appl_fixture", androidKey:"goog_fixture" };
  it("selects the correct production store without requiring a test key", () => {
    expect(resolveStoreKey({...config, platform:"android",testKey:undefined})).toBe("goog_fixture");
    expect(resolveStoreKey({...config, platform:"ios",testKey:undefined})).toBe("appl_fixture");
  });
  it("never falls back to Test Store when a release key is missing", () => {
    expect(resolveStoreKey({...config, platform:"android",androidKey:undefined})).toBeNull();
    expect(resolveStoreKey({...config, platform:"ios",iosKey:undefined})).toBeNull();
  });
  it("rejects production keys from the wrong store and test keys in releases", () => {
    expect(resolveStoreKey({...config, platform:"android",androidKey:"appl_fixture"})).toBeNull();
    expect(resolveStoreKey({...config, platform:"ios",iosKey:"test_fixture"})).toBeNull();
    expect(resolveStoreKey({...config, platform:"web"})).toBeNull();
  });
  it("uses only Test Store in preview, never production as a fallback", () => {
    expect(resolveStoreKey({...config, platform:"android",preview:true})).toBe("test_fixture");
    expect(resolveStoreKey({...config, platform:"ios",preview:true,testKey:undefined})).toBeNull();
  });
});

describe("native checkout policy", () => {
  it("never permits external checkout in a native store app", () => {
    expect(allowsExternalPurchase("android")).toBe(false);
    expect(allowsExternalPurchase("ios")).toBe(false);
    expect(allowsExternalPurchase("web")).toBe(true);
  });
  for (const language of ["pt-BR","en","es","fr","it"]) {
    it(`shows a localized notice, not an external purchase instruction (${language})`, () => {
      const [title, body, back] = androidPurchaseNotice(language);
      expect(title).toBeTruthy(); expect(body.length).toBeGreaterThan(50); expect(back).toBeTruthy();
      expect(body).not.toMatch(/https?:|stripe|assinar|website|site\.com/i);
      if(language!=="pt-BR")expect(body).not.toBe(androidPurchaseNotice("pt-BR")[1]);
    });
  }
  for (const file of ["subscription.tsx","credit-shop.tsx","market-ai-credits.tsx"]) {
    it(`protects the ${file} entry point, including deep links`, () => {
      const source=readFileSync(new URL(`../app/${file}`,import.meta.url),"utf8");
      expect(source).toContain('Platform.OS === "android"');
      expect(source).toContain("<AndroidPurchaseNotice");
      if(file==="subscription.tsx")expect(source).toContain("if (!allowsExternalPurchase(Platform.OS)) return;");
      else expect(source).toMatch(/const handleBuy = async[\s\S]{0,100}(Platform\.OS === "android"|!allowsExternalPurchase)/);
    });
  }
  it("does not initialize the purchase SDK on consumption-only Android or expose its external portal", () => {
    const sdk = readFileSync(new URL("../lib/revenuecat.tsx", import.meta.url),"utf8");
    expect(sdk).toMatch(/export function initializeRevenueCat\(\) \{[\s\S]{0,150}if \(Platform.OS === "android"\) return;/);
    expect(sdk).toContain('if (Platform.OS === "android") throw new Error("Android store purchases unavailable")');
    const screen=readFileSync(new URL("../app/subscription.tsx",import.meta.url),"utf8");
    expect(screen).toMatch(/const openPortal = async \(\) => \{\s*if \(!allowsExternalPurchase\(Platform.OS\)\) return;/);
    expect(screen).toContain('(hasStripeSub || isPastDue) && Platform.OS === "web"');
  });
});

describe("Android approximate location configuration", () => {
  const config = JSON.parse(readFileSync(new URL("../app.json", import.meta.url),"utf8")).expo.android;
  const screen = readFileSync(new URL("../app/create-post.tsx", import.meta.url),"utf8");
  it("retains approximate location but blocks precise and background permissions injected by libraries", () => {
    expect(config.permissions).toContain("android.permission.ACCESS_COARSE_LOCATION");
    expect(config.permissions).not.toContain("android.permission.ACCESS_FINE_LOCATION");
    expect(config.blockedPermissions).toEqual(expect.arrayContaining([
      "android.permission.ACCESS_FINE_LOCATION","android.permission.ACCESS_BACKGROUND_LOCATION",
    ]));
  });
  it("requests approximate permission explicitly and preserves a manual input", () => {
    expect(screen).toContain("PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION");
    expect(screen).toContain("setShowLocationInput");
    expect(screen).toContain('Platform.OS === "android" ? "" : result.formattedAddress');
  });
});
