import { initLocale } from "@/i18n";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter, usePathname, useSegments, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth, supabase } from "@/context/AuthContext";
import { AdminAccessProvider } from "@/context/AdminAccessContext";
import { PermissionsProvider } from "@/context/PermissionsContext";
import { FeatureFlagsProvider, useFeatureFlags } from "@/context/FeatureFlagsContext";
import { UnreadProvider } from "@/context/UnreadContext";
import { MarketFeedBadgeProvider } from "@/context/MarketFeedBadgeContext";
import { SidebarNav, useIsDesktop } from "@/components/ui/SidebarNav";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import * as SafeNotifications from "@/utils/safeNotifications";
import { installGlobalErrorHandler, reportCrash } from "@/lib/crashReporter";
import { initializeRevenueCat, SubscriptionProvider, loginRevenueCat } from "@/lib/revenuecat";
import { trackPageView } from "@/services/analytics/pageViewTracking";
import { EventInviteModal } from "@/components/events/EventInviteModal";
import { PushRegistration } from "@/components/PushRegistration";
import { nativeNotificationDestination } from "@/lib/notificationNavigation";
import { useEventInvite } from "@/lib/eventInvite/useEventInvite";
import { CAMPAIGN_AUDIENCE_ID, canPresentEventInvite } from "@/lib/eventInvite/core";

// Install global JS error handler as early as possible — before any provider
// or component renders. This catches fatal and non-fatal JS exceptions and
// reports them to our own crash_reports table.
installGlobalErrorHandler();

// Initialize RevenueCat IAP (iOS & Android only — not supported on web)
if (Platform.OS !== "web") {
  try { initializeRevenueCat(); } catch { /* non-fatal */ }
}

// NOTE: the foreground notification handler used to be registered here at module
// load. That is now done in a post-mount effect (see RootLayout) so that NO
// native notification work runs during module evaluation / app boot. On iOS the
// call is a no-op for now — registering the handler triggers a native
// `addListener` that throws an NSException at startup under the New Architecture
// and crashes the app (see utils/safeNotifications.ts for the full explanation).

// Cold-start deep links (app launched by tapping a push notification) are
// handled entirely by PushNotificationHandler below, once the authenticated
// user is available. RootLayoutNav no longer consumes the cold-start link, so
// there is a single owner and no risk of double-navigation.

// ── Push notification deep-link handler ──────────────────────────────────────
function PushNotificationHandler() {
  const router = useRouter();
  const { user } = useAuth();

  // On Android, both getLastNotificationResponseAsync() (cold-start path) and
  // addNotificationResponseReceivedListener (live path) can fire for the SAME
  // notification tap when the app was killed and re-launched by a notification.
  // Two rapid router.push() calls while a native transition is in progress
  // corrupt the Android back-stack and crash the app ("o app fechou").
  //
  // Fix: deduplicate by deepLink URL within a 2-second window.  The first
  // caller wins; the second is a no-op.  A setTimeout(0) defers each push
  // past any in-flight navigation transition so the native stack is settled.
  const lastNavRef = useRef<{ deepLink: string; at: number } | null>(null);
  const lastResponseRef = useRef<string | null>(null);

  const doNavigate = useCallback((deepLink: string) => {
    if (!deepLink.startsWith("/")) return;
    const now = Date.now();
    // Suppress duplicate: same path within 2 s
    if (lastNavRef.current?.deepLink === deepLink && now - lastNavRef.current.at < 2_000) return;
    lastNavRef.current = { deepLink, at: now };
    // Defer past any in-progress transition (critical on Android cold-start)
    setTimeout(() => {
      try { router.push(deepLink as Href); } catch { /* navigation state not ready */ }
    }, 0);
  }, [router]);

  useEffect(() => {
    if (!user?.id) return;
    let disposed = false;
    // Reset dedup on new login so fresh sessions re-act on pending notifications
    lastNavRef.current = null;
    lastResponseRef.current = null;

    // Cold-start path: app was launched by tapping a notification.
    // Registration is handled independently by PushRegistration after auth.
    const handleLastResponse = async () => {
      try {
        // Race against a 1.5 s timeout — getLastNotificationResponseAsync() can
        // hang indefinitely on Android when Google Play Services is unavailable
        // or push permissions have not been granted.
        const response = await Promise.race([
          SafeNotifications.getLastNotificationResponseAsync(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_500)),
        ]);
        if (response && !disposed) {
          const id = response.notification.request.identifier;
          if (lastResponseRef.current === id) return;
          lastResponseRef.current = id;
          const data = response.notification.request.content.data ?? {};
          const deepLink = nativeNotificationDestination(data);
          if (deepLink && typeof deepLink === "string") doNavigate(deepLink);
        }
      } catch {
        // Not available in Expo Go
      }
    };

    handleLastResponse();
    // iOS live emitters remain disabled for native crash safety. The async
    // response API is safe and lets a background notification tap navigate.
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    const resumeSub = AppState.addEventListener("change", state => {
      if (state === "active") {
        if (resumeTimer) clearTimeout(resumeTimer);
        resumeTimer = setTimeout(() => void handleLastResponse(), 300);
      }
    });

    // Live path: notification tap while app is foregrounded/backgrounded
    const sub = SafeNotifications.addNotificationResponseReceivedListener((response) => {
      try {
        const id = response.notification.request.identifier;
        if (lastResponseRef.current === id) return;
        lastResponseRef.current = id;
        const data = response.notification.request.content.data ?? {};
        const deepLink = nativeNotificationDestination(data);
        if (deepLink && typeof deepLink === "string") doNavigate(deepLink);
      } catch {
        // Safety net — never let a notification handler crash the app
      }
    });

    return () => {
      disposed = true;
      sub.remove();
      resumeSub.remove();
      if (resumeTimer) clearTimeout(resumeTimer);
    };
  }, [user?.id, doNavigate]);

  return null;
}

// ── RevenueCat user login syncer ──────────────────────────────────────────────
// Called once the Supabase user is known so RevenueCat can link purchases to
// the user's account. Runs inside QueryClientProvider + AuthProvider.
function RevenueCatUserSyncer() {
  const { user } = useAuth();
  const qc = useQueryClient();

  useEffect(() => {
    if (!user?.id) return;
    loginRevenueCat(user.id).then(() => {
      qc.invalidateQueries({ queryKey: ["revenuecat"] });
    });
  }, [user?.id, qc]);

  return null;
}

// ── Maintenance mode guard ────────────────────────────────────────────────────
function MaintenanceGuard() {
  const { isEnabled, isLoading: flagsLoading } = useFeatureFlags();
  const { profile, session, loading: authLoading } = useAuth();
  const router = useRouter();
  const manutencao = isEnabled("manutencao");

  useEffect(() => {
    // Wait for both feature flags and auth/profile to finish loading before acting.
    // This prevents premature sign-out while profile.is_admin is still being fetched.
    if (flagsLoading || authLoading) return;
    if (!session) return;
    if (profile?.is_admin) return;
    if (manutencao) {
      supabase.auth.signOut().then(() => {
        router.replace("/maintenance" as any);
      });
    }
  }, [manutencao, flagsLoading, authLoading, profile?.is_admin, session]);

  return null;
}

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

// Full-screen loading overlay shown on top of the (always-mounted) navigator while
// auth is resolving or while a redirect to the correct area is in flight. It is
// purely cosmetic — the navigator underneath is always live.
function LoadingOverlay() {
  const { bootPct, bootLabel } = useAuth();
  return (
    <View
      style={[
        StyleSheet.absoluteFillObject,
        { alignItems: "center", justifyContent: "center", backgroundColor: "#ffffff" },
      ]}
    >
      <ActivityIndicator color="#c9a84c" size="large" />
      <View style={{ width: 220, marginTop: 28 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
          <Text style={{ color: "#0d1b2a", fontSize: 11 }}>{bootLabel}</Text>
          <Text style={{ color: "#0d1b2a", fontSize: 11, fontWeight: "600" }}>{bootPct}%</Text>
        </View>
        <View style={{ height: 4, backgroundColor: "#e5e7eb", borderRadius: 2 }}>
          <View style={{ width: (220 * bootPct) / 100, height: 4, backgroundColor: "#c9a84c", borderRadius: 2 }} />
        </View>
      </View>
    </View>
  );
}

// ── Single permanent navigator ──────────────────────────────────────────────
// Every route — auth screens AND authenticated screens — is registered here and
// the Stack is ALWAYS mounted, regardless of auth state. This is the core of the
// post-login freeze fix: because the navigator is never torn down or swapped
// based on auth state, router.replace() always has a mounted target and can
// never silently fail and strand the user on a blank navy screen.
function AppStack() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="market-ai-public" options={{ headerShown: false }} />
      <Stack.Screen name="social-complete" options={{ headerShown: false }} />
      <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="maintenance" options={{ headerShown: false }} />
      <Stack.Screen name="create-post" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
      <Stack.Screen name="search" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="certifications" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="settings" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="subscription" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="corporate-invitations" options={{ headerShown: false, animation: "slide_from_right" }} />
      <Stack.Screen name="edit-profile" options={{ presentation: "modal" }} />
      <Stack.Screen name="events" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="opportunities" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="groups" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="group-settings/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="new-group" options={{ presentation: "modal" }} />
      <Stack.Screen name="my-events" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="new-message" options={{ presentation: "modal" }} />
      <Stack.Screen name="chat/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="group-chat/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="story/[id]" options={{ animation: "fade", presentation: "fullScreenModal" }} />
      <Stack.Screen name="story-viewer" options={{ animation: "fade", presentation: "fullScreenModal" }} />
      <Stack.Screen name="post/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="profile/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="empresa" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="artigos" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="artigos/meus" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="artigo/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="artigo/novo" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="artigo/editar/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="event/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="job/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="opportunity/[id]" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="conexoes" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="analytics" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="privacy-security" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="notification-settings" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="terms-of-use" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="privacy-policy" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="contact" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="report-bug" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="admin" options={{ headerShown: false }} />
    </Stack>
  );
}

function RootLayoutNav() {
  const {
    session,
    loading,
    isRecovering,
    mustChangePassword,
    needsProfileCompletion,
    profileChecked,
  } = useAuth();
  const { isEnabled } = useFeatureFlags();
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();
  const { redirect } = useLocalSearchParams<{ redirect?: string }>();
  const isDesktop = useIsDesktop();
  const manutencao = isEnabled("manutencao");
  const lastTrackedRouteRef = useRef<string | null>(null);

  // RootLayoutNav is permanently mounted, so this observes every Expo Router
  // screen (including screens added later) without instrumenting individual files.
  // Keep only the last key: returning to a prior screen after another navigation
  // is a genuine view, while effect reruns for the same navigation are ignored.
  useEffect(() => {
    if (Platform.OS === "web" || !pathname) return;
    const routeKey = `${pathname}|${segments.join("/")}`;
    if (lastTrackedRouteRef.current === routeKey) return;
    lastTrackedRouteRef.current = routeKey;
    void trackPageView(pathname, segments);
  }, [pathname, segments]);

  // Auth is "ready" once the session state is known and — when logged in — the
  // first profile fetch has resolved. Both conditions have upstream timeouts in
  // AuthContext, so authReady always settles within a few seconds.
  const authReady = !loading && !(session && !profileChecked);

  // Single source of truth for auth-driven navigation. The navigator is always
  // mounted (see render below), so these redirects can never fail silently.
  // There are no refs, no "navInitiated" latch, and no safety-net timers — the
  // previous design's many guard layers existed only to paper over the
  // conditional-Stack-swap bug that this permanent Stack removes entirely.
  useEffect(() => {
    if (!authReady) return;

    // The register screen owns its entire navigation flow: the account is
    // created mid-form (so the user becomes authenticated while still on
    // register) and register.tsx self-navigates to /subscription or /(tabs)
    // when done. Never redirect away from it — in particular, a transient
    // needsProfileCompletion=true must not bounce the user to /social-complete.
    if (pathname.includes("register")) return;

    const root = segments[0] as string | undefined;
    const inAuthGroup = root === "(auth)";
    const onAuthCallback = root === "auth"; // app/auth/callback.tsx (OAuth)
    const onMaintenance = root === "maintenance";
    const onSocialComplete = root === "social-complete";
    const onGate = root === undefined; // transient: no route resolved yet
    const onPublicMarketAi = pathname === "/market-ai-public";

    // Password recovery / forced password change always takes precedence.
    if (isRecovering || mustChangePassword) {
      if (!pathname.includes("reset-password")) {
        router.replace("/(auth)/reset-password" as any);
      }
      return;
    }

    // ── Unauthenticated ──
    if (!session) {
      if (onAuthCallback) return; // let the OAuth callback finish exchanging the code
      if (onPublicMarketAi) return;
      if (manutencao) {
        if (!onMaintenance && !inAuthGroup) router.replace("/maintenance" as any);
      } else if (!inAuthGroup) {
        router.replace("/(auth)/login" as any);
      }
      return;
    }

    // ── Authenticated ──
    // Social-auth users who still need to finish their profile go to social-complete.
    if (needsProfileCompletion) {
      if (!onSocialComplete) router.replace("/social-complete" as any);
      return;
    }

    // Authenticated with a complete profile: move them off the auth / callback /
    // maintenance / gate screens into the app. We deliberately do NOT redirect
    // from the register screen (it drives its own post-signup navigation, which
    // may target /subscription) nor from any in-app screen the user opened.
    if (onPublicMarketAi || onGate || onMaintenance || onAuthCallback || (inAuthGroup && !pathname.includes("register"))) {
      router.replace(redirect === "market-ai" ? "/(tabs)/market-ai" as any : "/(tabs)" as any);
    }
  }, [
    authReady,
    session,
    isRecovering,
    mustChangePassword,
    needsProfileCompletion,
    manutencao,
    segments,
    pathname,
    redirect,
    router,
  ]);

  // iOS (New Architecture + buildReactNativeFromSource): useSegments() sometimes
  // does NOT update after router.replace(), keeping any onCorrectArea check false
  // forever and trapping the user on a blue loading screen permanently.
  // The nav effect above still fires and navigates correctly on the native side.
  // Removing the onCorrectArea guard means at most a single-frame (<16ms) flash
  // of the wrong screen for cached-auth users during the in-flight redirect —
  // imperceptible in practice, and far better than an infinite blue screen.
  const showOverlay = !authReady;
  const showSidebar = isDesktop && !!session && !isRecovering && !mustChangePassword;
  const eventInvite = useEventInvite({
    userId: CAMPAIGN_AUDIENCE_ID,
    ready: authReady && !isRecovering && !mustChangePassword && !needsProfileCompletion &&
      !manutencao && canPresentEventInvite(pathname),
  });

  return (
    <>
      {!!session && !isRecovering && !mustChangePassword && (
        <>
          <PushRegistration />
          <PushNotificationHandler />
          <MaintenanceGuard />
        </>
      )}

      <View style={{ flex: 1, flexDirection: showSidebar ? "row" : "column" }}>
        {showSidebar && <SidebarNav key="sidebar" />}
        <View key="appstack" style={{ flex: 1 }}>
          <AppStack />
        </View>
      </View>

      {showOverlay && <LoadingOverlay />}
      <EventInviteModal visible={eventInvite.visible} onDismiss={eventInvite.dismiss} />
    </>
  );
}

function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  // Safety-net: if useFonts gets stuck (neither resolves nor errors — possible
  // on rare asset-registration failures in the native runtime), force the app
  // to proceed after 3s so the splash screen never stays up indefinitely.
  const [fontTimeout, setFontTimeout] = useState(false);
  const [localeReady, setLocaleReady] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setFontTimeout(true), 3_000);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    // Restore persisted language before first render
    initLocale().finally(() => setLocaleReady(true));
  }, []);

  useEffect(() => {
    // Register the foreground notification handler once, AFTER mount (never at
    // module-eval). Without this, foreground notifications are silently dropped
    // on Android. On iOS this is a no-op for now — the native addListener it
    // triggers crashes the app at startup under the New Architecture
    // (see utils/safeNotifications.ts).
    SafeNotifications.setNotificationHandler({
      handleNotification: async (notification: { request: { content: { data?: { type?: string } } } }) => {
        // Message banners are rendered by UnreadProvider (including on iOS).
        // Do not show a second Android banner/sound for the same message.
        const message = ["direct_message", "group_message"].includes(notification.request.content.data?.type ?? "");
        return {
          shouldShowAlert: !message,
          shouldShowBanner: !message,
          shouldShowList: true,
          shouldPlaySound: !message,
          shouldSetBadge: false,
        };
      },
    });
  }, []);

  const fontsReady = fontsLoaded || !!fontError || fontTimeout;

  useEffect(() => {
    if (fontsReady && localeReady) {
      // Wrap in catch: on iOS (New Architecture + source build) hideAsync() can
      // reject if the native ExpoSplashScreen module isn't fully ready yet.
      SplashScreen.hideAsync().catch(() => {
        try { SplashScreen.hide(); } catch { /* ignore — best-effort */ }
      });
    }
  }, [fontsReady, localeReady]);

  // Show spinner + progress bar while fonts are loading (before AuthContext mounts).
  if (!fontsReady || !localeReady) return (
    <View style={{ flex: 1, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color="#c9a84c" size="large" />
      <View style={{ width: 220, marginTop: 28 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
           <Text style={{ color: "#0d1b2a", fontSize: 11 }}>{!fontsReady ? "Carregando fontes…" : "Carregando idioma…"}</Text>
           <Text style={{ color: "#0d1b2a", fontSize: 11, fontWeight: "600" }}>{!fontsReady ? "5%" : "10%"}</Text>
        </View>
        <View style={{ height: 4, backgroundColor: "#e5e7eb", borderRadius: 2 }}>
           <View style={{ width: !fontsReady ? 11 : 22, height: 4, backgroundColor: "#c9a84c", borderRadius: 2 }} />
        </View>
      </View>
    </View>
  );

  return (
    <ErrorBoundary
      onError={(error, stack) => {
        if (__DEV__) {
          console.error("[RootErrorBoundary]", error, stack);
        }
        reportCrash({
          type: "render_error",
          message: error?.message,
          stack: error?.stack,
          component_stack: stack,
        });
      }}
    >
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <AuthProvider>
                <AdminAccessProvider>
                  <FeatureFlagsProvider>
                    <PermissionsProvider>
                      <SubscriptionProvider>
                        <UnreadProvider>
                          <MarketFeedBadgeProvider>
                            <RevenueCatUserSyncer />
                            <RootLayoutNav />
                          </MarketFeedBadgeProvider>
                        </UnreadProvider>
                      </SubscriptionProvider>
                    </PermissionsProvider>
                  </FeatureFlagsProvider>
                </AdminAccessProvider>
              </AuthProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

export default RootLayout;
