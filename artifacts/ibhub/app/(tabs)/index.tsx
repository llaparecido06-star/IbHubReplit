import { useTranslation } from "react-i18next";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useRouter, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as SafeNotifications from "@/utils/safeNotifications";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  AppStateStatus,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  ViewToken,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons } from "@/components/ui/Icon";
import { Post, PostCard, ReactionType } from "@/components/feed/PostCard";
import { LikesModal } from "@/components/feed/LikesModal";
import { StoryBar } from "@/components/feed/StoryBar";
import { Avatar } from "@/components/ui/Avatar";
import { SkeletonFeed } from "@/components/ui/SkeletonCard";
import { useAuth } from "@/context/AuthContext";
import { useFeatureFlags } from "@/context/FeatureFlagsContext";
import { usePermissions } from "@/context/PermissionsContext";
import { useColors } from "@/hooks/useColors";
import { friendlyErrorMessage } from "@/hooks/useAsyncAction";
import * as API from "@/services/api";
import type { SuggestedProfile } from "@/services/api";
import { supabase } from "@/context/AuthContext";
import { EventInviteModal } from "@/components/events/EventInviteModal";
import { useEventInvite } from "@/lib/eventInvite/useEventInvite";
import { MentionInput } from "@/components/ui/MentionInput";

const STORAGE_KEY = "ibhub_feed_posts_v3";
const POLL_DURATIONS = ["24 horas", "3 dias", "7 dias", "2 semanas"];

const SENSORY_TAGS = [
  "Frutado","Amadeirado","Floral","Mineral","Taninos Fortes",
  "Taninos Suaves","Acidez Alta","Acidez Baixa","Encorpado","Leve",
  "Doce","Seco","Especiado","Herbáceo","Tostado","Amanteigado",
];




/* ── Video preview component (expo-video hook must live at component level) ── */
function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  return (
    <VideoView
      player={player}
      nativeControls
      contentFit="cover"
      style={{ width: "100%", height: 200, borderRadius: 12 }}
    />
  );
}

/* ── Stars component ── */
function StarRating({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
      {[1,2,3,4,5].map((star) => (
        <TouchableOpacity key={star} onPress={() => onChange(star)}>
          <MaterialCommunityIcons
            name={star <= value ? "star" : "star-outline"}
            size={30}
            color={star <= value ? colors.gold : colors.border}
          />
        </TouchableOpacity>
      ))}
      <Text style={{ fontSize: 16, fontWeight: "700", color: "#0d1b2a", marginLeft: 6 }}>{value}/5</Text>
    </View>
  );
}

export default function FeedScreen() {
  const { t } = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const { user, profile, activeCompany, setActiveCompany, session } = useAuth();
  const { isEnabled: isFlagEnabled } = useFeatureFlags();
  const { planTier } = usePermissions();

  // Limites de vídeo por plano: planos pagos → 1h/2GB; gratuito → 5min/500MB
  const isPaidPlan = planTier !== "gratuito";
  const VIDEO_MAX_DURATION_SEC = isPaidPlan ? 3600 : 300;
  const VIDEO_MAX_BYTES        = isPaidPlan ? 2 * 1024 * 1024 * 1024 : 500 * 1024 * 1024;
  const VIDEO_DURATION_LABEL   = isPaidPlan ? "1 hora" : "5 minutos";
  const VIDEO_SIZE_LABEL       = isPaidPlan ? "2 GB" : "500 MB";
  const insets = useSafeAreaInsets();

  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedNetworkError, setFeedNetworkError] = useState(false);
  const [hasMoreFeed, setHasMoreFeed] = useState(true);
  const feedOffsetRef = useRef(0);
  const isLoadingMoreRef = useRef(false);
  const isPostingRef = useRef(false);
  const [likingPostIds, setLikingPostIds] = useState<Set<string>>(new Set());
  const [isPublishing, setIsPublishing] = useState(false);
  const FEED_PAGE_SIZE = 15;

  // New posts banner
  const [newPosts, setNewPosts]                     = useState<Post[]>([]);
  const newPostsBannerAnim                          = useRef(new Animated.Value(0)).current;
  const flatListRef                                 = useRef<FlatList>(null);
  // View tracking
  const viewTimers                                  = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  // Single-active video: only one video plays at a time across the feed.
  const [activeVideoPostId, setActiveVideoPostId]   = useState<string | null>(null);

  // Connection suggestions
  const [suggestions, setSuggestions] = useState<SuggestedProfile[]>([]);
  const [connectingId, setConnectingId] = useState<string | null>(null);

  // Notification badge
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  // Likes modal
  const [likesModalPost, setLikesModalPost] = useState<{ id: string; count: number } | null>(null);

  // Modals
  const [showCreateMenu, setShowCreateMenu]         = useState(false);
  const [showCreatePost, setShowCreatePost]         = useState(false);
  const [showWineReview, setShowWineReview]         = useState(false);
  const [showHamburger, setShowHamburger]           = useState(false);
  const drawerSlide = useRef(new Animated.Value(-315)).current;

  // Company mode — activeCompany lives in AuthContext so all tabs can access it
  const [companyPages, setCompanyPages]             = useState<API.CompanyPage[]>([]);

  // Create post state
  const [postMode, setPostMode]                     = useState<"foto" | "video" | "poll" | "pdf">("foto");
  const [postContent, setPostContent]               = useState("");
  const [postImageUris, setPostImageUris]           = useState<string[]>([]);
  const [postVideoUri, setPostVideoUri]             = useState<string | null>(null);
  const [postPdfUri, setPostPdfUri]                 = useState<string | null>(null);
  const [postPdfName, setPostPdfName]               = useState<string | null>(null);
  const [postLocation, setPostLocation]             = useState("");
  const [showLocationInput, setShowLocationInput]   = useState(false);
  const [pollQuestion, setPollQuestion]             = useState("");
  const [pollOptions, setPollOptions]               = useState(["", ""]);
  const [pollDuration, setPollDuration]             = useState(POLL_DURATIONS[0]);
  const [durationOpen, setDurationOpen]             = useState(false);
  const [pollAllowMultiple, setPollAllowMultiple]   = useState(false);

  // Wine review state
  const [wineName, setWineName]                     = useState("");
  const [wineSafra, setWineSafra]                   = useState("");
  const [wineEan, setWineEan]                       = useState("");
  const [wineGrape, setWineGrape]                   = useState("");
  const [wineRegion, setWineRegion]                 = useState("");
  const [wineProducer, setWineProducer]             = useState("");
  const [wineCountry, setWineCountry]               = useState("");
  const [wineStars, setWineStars]                   = useState(4);
  const [wineScore, setWineScore]                   = useState(85);
  const [selectedTags, setSelectedTags]             = useState<string[]>([]);
  const [wineHarmonizacao, setWineHarmonizacao]     = useState("");
  const [wineObs, setWineObs]                       = useState("");
  const [wineImageUri, setWineImageUri]             = useState<string | null>(null);

  const eventInvite = useEventInvite({
    userId: user?.id ?? "",
    ready: !!user?.id && !!profile && !loading && !showCreateMenu && !showCreatePost && !showWineReview && !showHamburger && !likesModalPost,
  });

  const { width: screenW } = useWindowDimensions();
  const isTablet = screenW >= 768;
  const topPad    = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 84 : 84 + insets.bottom;
  const firstName = profile?.full_name?.split(" ")[0] ?? "você";

  // ── "Latest ref" pattern for values that should NOT trigger callback recreation ──
  // session?.access_token changes on every TOKEN_REFRESHED (new JWT string).
  // If we include it in loadPosts/loadMorePosts/onRefresh deps, those callbacks
  // are recreated and their useEffects re-fire on every Android token refresh —
  // reloading the entire feed from scratch multiple times per login session.
  //
  // Similarly, profile?.areas_of_expertise is a new array reference on every
  // fetchProfile call (created with object spread in AuthContext). Including it
  // in loadSuggestions deps causes suggestions to be re-fetched on every
  // TOKEN_REFRESHED, even though the actual values haven't changed.
  //
  // Solution: store the latest values in refs so callbacks can always access the
  // current value without adding them to the dependency array.
  const sessionTokenRef = useRef(session?.access_token);
  sessionTokenRef.current = session?.access_token;

  // Guards the one-shot empty-feed retry in loadPosts so it fires at most once
  // per mount, not on every loadPosts re-run (e.g. when activeCompany changes).
  const emptyFeedRetriedRef = useRef(false);

  const profileAreasRef = useRef<string[]>(profile?.areas_of_expertise ?? []);
  profileAreasRef.current = profile?.areas_of_expertise ?? [];

  const profileCompanyRef = useRef<string | null>(profile?.company ?? null);
  profileCompanyRef.current = profile?.company ?? null;

  // ── Push-token registration ────────────────────────────────────────────────
  // Deliberately done here (feed screen) instead of _layout.tsx so that the
  // OS permission dialog only appears after the main feed is fully visible.
  // A 2-second delay lets the navigation transition settle first, preventing
  // the dialog from flashing over the onboarding stack.
  const pushRegistered = useRef(false);
  useEffect(() => {
    if (!user?.id || pushRegistered.current) return;
    pushRegistered.current = true;

    // Resolve EAS projectId from two possible locations in the SDK.
    // expo-constants exposes it differently depending on the build type
    // (development client vs EAS production build).
    const easExtra = (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.eas;
    const PUSH_PROJECT_ID =
      (easExtra as Record<string, unknown> | undefined)?.projectId as string | undefined
      ?? (Constants as any).easConfig?.projectId as string | undefined
      ?? undefined;

    /** Single attempt: request permission, fetch token, upsert + prune stale. */
    async function doRegister(userId: string): Promise<void> {
      const { status } = await SafeNotifications.requestPermissionsAsync();
      if (status !== "granted") return; // user denied — no retry needed

      const tokenResult = await SafeNotifications.getExpoPushTokenAsync(
        PUSH_PROJECT_ID ? { projectId: PUSH_PROJECT_ID } : undefined,
      );
      const token = tokenResult.data;
      if (!token) {
        console.warn("[Push] getExpoPushTokenAsync returned null — projectId:", PUSH_PROJECT_ID ?? "none (builds may fail)");
        throw new Error("empty token");
      }

      // Upsert new token (create or refresh updated_at for existing pair)
      const { error: upsertErr } = await supabase
        .from("push_tokens")
        .upsert(
          { user_id: userId, token, updated_at: new Date().toISOString() },
          { onConflict: "user_id,token" },
        );
      if (upsertErr) {
        console.warn("[Push] upsert failed:", upsertErr.message);
        throw upsertErr; // surface to retry loop
      }

      // Remove stale tokens for this user (different token value = old device
      // or app reinstall). This prevents dead-token accumulation and ensures
      // the first notification after reinstall is delivered without requiring
      // a DeviceNotRegistered round-trip first.
      await supabase
        .from("push_tokens")
        .delete()
        .eq("user_id", userId)
        .neq("token", token);
    }

    /** Retry with backoff: immediately → 30 s → 2 min. */
    async function registerWithRetry(userId: string): Promise<void> {
      const delays = [0, 30_000, 120_000];
      for (let attempt = 0; attempt < delays.length; attempt++) {
        if (delays[attempt] > 0) {
          await new Promise<void>(resolve => setTimeout(resolve, delays[attempt]));
        }
        try {
          await doRegister(userId);
          return; // success — stop retrying
        } catch (err: any) {
          if (attempt < delays.length - 1) {
            console.warn(`[Push] registration attempt ${attempt + 1} failed, will retry:`, err?.message ?? err);
          } else {
            console.error("[Push] all registration attempts exhausted:", err?.message ?? err);
          }
        }
      }
    }

    const timer = setTimeout(() => void registerWithRetry(user.id), 2_000);
    return () => clearTimeout(timer);
  }, [user?.id]);

  const loadPosts = useCallback(async () => {
    feedOffsetRef.current = 0;
    isLoadingMoreRef.current = false;
    setFeedNetworkError(false);
    // Try real Supabase data first
    if (user?.id) {
      try {
        // Use sessionTokenRef so a new JWT (TOKEN_REFRESHED) does NOT recreate
        // this callback and re-fire the loadPosts useEffect every token refresh.
        let realPosts = await API.fetchFeedPosts(user.id, activeCompany?.id, 0, FEED_PAGE_SIZE, sessionTokenRef.current);
        // The feed is a global chronological list, so 0 posts on the first load
        // almost always means a transient failure (token not ready yet, or a 401
        // right after boot) rather than a genuinely empty feed. Retry ONCE after
        // a short delay — loadPosts itself does not re-run when the token later
        // arrives, so without this the feed can stay empty until a manual refresh.
        if (realPosts.length === 0 && !emptyFeedRetriedRef.current) {
          emptyFeedRetriedRef.current = true;
          await new Promise((r) => setTimeout(r, 2500));
          realPosts = await API.fetchFeedPosts(user.id, activeCompany?.id, 0, FEED_PAGE_SIZE, sessionTokenRef.current);
        }
        if (realPosts.length > 0) {
          setPosts(realPosts);
          feedOffsetRef.current = realPosts.length;
          setHasMoreFeed(realPosts.length >= FEED_PAGE_SIZE);
          await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(realPosts));
          setLoading(false);
          return;
        }
      } catch {
        setFeedNetworkError(true);
      }
    }
    // Fallback: cached (only real posts, strip any legacy mock posts)
    try {
      const cached = await AsyncStorage.getItem(STORAGE_KEY);
      if (cached) {
        const parsed: Post[] = JSON.parse(cached);
        const realCached = parsed.filter(p => !p.id.startsWith('post_'));
        if (realCached.length !== parsed.length) {
          if (realCached.length > 0) {
            await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(realCached));
          } else {
            await AsyncStorage.removeItem(STORAGE_KEY);
          }
        }
        if (realCached.length > 0) {
          setPosts(realCached);
          feedOffsetRef.current = realCached.length;
          setHasMoreFeed(true);
          setLoading(false);
          return;
        }
      }
    } catch {}
    setPosts([]);
    setHasMoreFeed(false);
    setLoading(false);
  // sessionTokenRef is intentionally omitted — it is a ref and never changes
  // identity; the current value is always read at call time.
  }, [user?.id, activeCompany?.id]);

  const loadMorePosts = useCallback(async () => {
    if (isLoadingMoreRef.current || !hasMoreFeed || !user?.id) return;
    isLoadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const more = await API.fetchFeedPosts(user.id, activeCompany?.id, feedOffsetRef.current, FEED_PAGE_SIZE, sessionTokenRef.current);
      if (more.length > 0) {
        setPosts(prev => {
          const existingIds = new Set(prev.map(p => p.id));
          const fresh = more.filter(p => !existingIds.has(p.id));
          return [...prev, ...fresh];
        });
        feedOffsetRef.current += more.length;
      }
      setHasMoreFeed(more.length >= FEED_PAGE_SIZE);
    } catch {
      Alert.alert(t("feed.connection_error_title"), t("feed.connection_error"));
    } finally {
      setLoadingMore(false);
      isLoadingMoreRef.current = false;
    }
  }, [user?.id, activeCompany?.id, hasMoreFeed]);

  const loadSuggestions = useCallback(async () => {
    if (!user?.id) return;
    // Use refs so that profile changes (new array/object references created by
    // fetchProfile's object spread on every TOKEN_REFRESHED) do NOT recreate
    // this callback and spam the suggestions endpoint repeatedly.
    const data = await API.fetchSuggestedConnections(
      user.id, profileAreasRef.current, profileCompanyRef.current, 10
    );
    setSuggestions(data);
  // profileAreasRef / profileCompanyRef are intentionally omitted — they are
  // refs whose identity is stable; the current value is always read at call time.
  }, [user?.id]);

  useEffect(() => { loadSuggestions(); }, [loadSuggestions]);

  const loadCompanyPages = useCallback(async () => {
    if (!user?.id) return;
    const pages = await API.fetchUserCompanyPages(user.id);
    setCompanyPages(pages);
  }, [user?.id]);

  // Reload company pages every time the feed screen comes into focus
  // so newly created pages appear immediately after returning from manage-business-page
  useFocusEffect(useCallback(() => { loadCompanyPages(); }, [loadCompanyPages]));

  // Notification badge — fetch count on focus, realtime for instant updates
  useFocusEffect(useCallback(() => {
    if (!user?.id) return;
    API.getUnreadNotifCount(user.id).then(setUnreadNotifCount);
  }, [user?.id]));

  useEffect(() => {
    if (!user?.id) return;
    const uid = Math.random().toString(36).slice(2, 8);
    const ch = supabase
      .channel(`notif_badge_${user.id}_${uid}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${user.id}`,
      }, () => {
        setUnreadNotifCount(prev => prev + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id]);

  const handleConnect = useCallback(async (targetId: string) => {
    if (!user?.id || connectingId) return;
    const suggestion = suggestions.find(s => s.id === targetId);
    const alreadyFollowing = suggestion?.is_following ?? false;
    setConnectingId(targetId);
    // Optimistic update
    setSuggestions(prev => prev.map(s =>
      s.id === targetId ? { ...s, connection_status: "pending", is_following: true } : s
    ));
    await API.sendConnectionRequest(targetId, user.id);
    if (!alreadyFollowing) {
      await API.toggleFollow(targetId, user.id, false);
    }
    setConnectingId(null);
  }, [user?.id, connectingId, suggestions]);

  const handleFollowSuggestion = useCallback(async (targetId: string) => {
    if (!user?.id) return;
    const suggestion = suggestions.find(s => s.id === targetId);
    const isFollowing = suggestion?.is_following ?? false;
    setSuggestions(prev => prev.map(s =>
      s.id === targetId ? { ...s, is_following: !isFollowing } : s
    ));
    await API.toggleFollow(targetId, user.id, isFollowing);
  }, [user?.id, suggestions]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    feedOffsetRef.current = 0;
    isLoadingMoreRef.current = false;
    if (user?.id) {
      try {
        const realPosts = await API.fetchFeedPosts(user.id, activeCompany?.id, 0, FEED_PAGE_SIZE, sessionTokenRef.current);
        if (realPosts.length > 0) {
          setPosts(realPosts);
          feedOffsetRef.current = realPosts.length;
          setHasMoreFeed(realPosts.length >= FEED_PAGE_SIZE);
          await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(realPosts));
          setRefreshing(false);
          return;
        }
      } catch {
        Alert.alert(t("feed.connection_error_title"), t("feed.connection_error"));
      }
    }
    // The fetch returned [] (or threw). A global chronological feed is never
    // genuinely empty in practice — [] here almost always means a transient
    // auth/network failure (e.g. pull-to-refresh at night with an expired JWT
    // before the foreground token refresh lands). Do NOT wipe the AsyncStorage
    // cache and the on-screen posts: that converts a transient failure into a
    // persistent "Nenhuma publicação ainda" empty state. Keep whatever is
    // currently displayed and let the next successful load overwrite it.
    setRefreshing(false);
  }, [user?.id, activeCompany?.id]);

  useEffect(() => { loadPosts(); }, [loadPosts]);

  // ── Re-fetch on foreground when screen is blank ──────────────────────────
  // On iOS the JS thread is suspended in background; the JWT can expire while
  // the app is idle. When the user brings the app back to the foreground and
  // the feed is blank (failed load due to expired token), this listener resets
  // the one-shot retry guard and calls loadPosts() again so the user sees
  // content without having to manually pull-to-refresh.
  //
  // The 1500 ms delay gives the AuthContext foreground handler time to finish
  // refreshing the session and seeding setCachedSession() BEFORE we read the
  // token inside fetchFeedPosts. Without the delay there is a race: our
  // loadPosts() fires in the same JS tick as the auth refresh, reads the stale
  // (expired) token from the cache, gets [] back, and leaves the feed blank.
  useEffect(() => {
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const handleAppState = (nextState: AppStateStatus) => {
      if (nextState !== "active") return;
      if (!user?.id) return;
      // Always reset the retry guard so a fresh attempt can retry once more.
      emptyFeedRetriedRef.current = false;
      if (posts.length === 0 && !loading) {
        retryTimer = setTimeout(() => { void loadPosts(); }, 1500);
      }
    };
    const sub = AppState.addEventListener("change", handleAppState);
    return () => {
      sub.remove();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [user?.id, posts.length, loading, loadPosts]);

  // ── Feed loading safety-net ──────────────────────────────────────────────
  // `loading` starts as true and is set to false inside loadPosts, which runs
  // all Supabase fetches without a timeout. If the network hangs indefinitely
  // (e.g. no connectivity and no cached data), `loading` would never reach
  // false and the skeleton/spinner would show forever. This safety-net ensures
  // the screen always unblocks within 10 s, even on total network failure.
  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(prev => {
        if (prev) {
          console.warn("[FeedScreen] loading safety-net fired after 10 s — unblocking feed");
        }
        return false;
      });
    }, 10_000);
    return () => clearTimeout(timer);
  }, []); // intentionally runs once on mount only

  // ── Cleanup pending view timers on unmount ──
  useEffect(() => {
    return () => {
      Object.values(viewTimers.current).forEach(clearTimeout);
      viewTimers.current = {};
    };
  }, []);

  // ── Realtime: remove accepted connections from suggestions ──
  useEffect(() => {
    if (!user?.id) return;
    const uid = Math.random().toString(36).slice(2, 8);
    const ch = supabase
      .channel(`connections_suggestions_${user.id}_${uid}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "connections",
      }, (payload) => {
        const row = payload.new as any;
        if (row.status !== "accepted") return;
        const isInvolved =
          row.requester_id === user.id || row.receiver_id === user.id;
        if (!isInvolved) return;
        const otherId = row.requester_id === user.id ? row.receiver_id : row.requester_id;
        setSuggestions(prev => prev.filter(s => s.id !== otherId));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id]);

  // ── Realtime subscriptions: posts, likes, comments ──
  useEffect(() => {
    if (!user?.id) return;
    const uid = Math.random().toString(36).slice(2, 8);
    const channel = supabase
      .channel(`feed-realtime_${uid}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "posts" }, async (payload) => {
        const raw = payload.new as any;
        if (raw.user_id === user.id) return; // our own post is already added optimistically
        const full = await API.fetchPostById(raw.id, user.id);
        if (!full) return;
        // Skip posts from shadowbanned users (server-side shadowban enforcement for realtime path)
        if (full.author?.is_shadowbanned) return;
        setPosts(prev => {
          if (prev.some(p => p.id === full.id)) return prev;
          setNewPosts(np => [...np, full]);
          Animated.spring(newPostsBannerAnim, { toValue: 1, useNativeDriver: true, speed: 14 }).start();
          return prev;
        });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "likes" }, (payload) => {
        const postId   = (payload.new as any)?.post_id;
        const actorId  = (payload.new as any)?.user_id;
        if (!postId) return;
        // Skip own actions — already handled by optimistic update
        if (actorId === user.id) return;
        setPosts(prev => prev.map(p =>
          p.id === postId ? { ...p, likes_count: p.likes_count + 1 } : p
        ));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "likes" }, (payload) => {
        const postId  = (payload.old as any)?.post_id;
        const actorId = (payload.old as any)?.user_id;
        if (!postId) return;
        if (actorId === user.id) return;
        setPosts(prev => prev.map(p =>
          p.id === postId ? { ...p, likes_count: Math.max(0, p.likes_count - 1) } : p
        ));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "comments" }, (payload) => {
        const postId  = (payload.new as any)?.post_id;
        const actorId = (payload.new as any)?.user_id;
        if (!postId) return;
        if (actorId === user.id) return;
        setPosts(prev => prev.map(p =>
          p.id === postId ? { ...p, comments_count: p.comments_count + 1 } : p
        ));
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id]);

  const handleShowNewPosts = () => {
    Animated.spring(newPostsBannerAnim, { toValue: 0, useNativeDriver: true, speed: 20 }).start();
    setPosts(prev => {
      const existingIds = new Set(prev.map(p => p.id));
      const toInsert = newPosts.filter(p => !existingIds.has(p.id));
      return [...toInsert, ...prev];
    });
    setNewPosts([]);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  // ── Viewable items tracking ──
  // Two viewability passes:
  //   1. 25% threshold drives view-count tracking.
  //   2. 60% threshold elects the active video post (videos only).
  const onViewCountItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    viewableItems.forEach(({ item, isViewable }) => {
      const post = item as Post;
      if (isViewable) {
        if (!viewTimers.current[post.id]) {
          viewTimers.current[post.id] = setTimeout(() => {
            setPosts(prev => prev.map(p =>
              p.id === post.id ? { ...p, view_count: (p.view_count ?? 0) + 1 } : p
            ));
            API.incrementViewCount(post.id);
            delete viewTimers.current[post.id];
          }, 1000);
        }
      } else {
        if (viewTimers.current[post.id]) {
          clearTimeout(viewTimers.current[post.id]);
          delete viewTimers.current[post.id];
        }
      }
    });
  }, []);

  const onAutoPlayItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const videoItems = viewableItems.filter(v => {
      if (!v.isViewable || !v.item) return false;
      return !!(v.item as Post).video_url;
    });
    if (videoItems.length === 0) {
      setActiveVideoPostId(null);
      return;
    }
    // Among the visible video posts, the one closest to the middle of the
    // viewable list is the most-centered.
    const mid = videoItems[Math.floor(videoItems.length / 2)];
    setActiveVideoPostId((mid.item as Post).id);
  }, []);

  const viewabilityConfigCallbackPairs = useRef([
    { viewabilityConfig: { viewAreaCoveragePercentThreshold: 25 }, onViewableItemsChanged: onViewCountItemsChanged },
    { viewabilityConfig: { viewAreaCoveragePercentThreshold: 60 }, onViewableItemsChanged: onAutoPlayItemsChanged },
  ]).current;

  // Reels-style swipe navigation between video posts. Skips non-video posts
  // and animates to the next/previous video. The viewability callback above
  // promotes it to the active video once it lands in the viewport. We also
  // remember the swipe target with a bumping nonce so the FeedVideo for
  // *that specific post* can force play even if it had been user-paused —
  // ordinary scrolling never bumps the nonce so paused videos stay paused.
  const [swipeTarget, setSwipeTarget] = useState<{ id: string; nonce: number } | null>(null);
  const jumpToVideo = useCallback((currentId: string, direction: 1 | -1) => {
    const videoIdxList: number[] = [];
    posts.forEach((p, i) => { if (p.video_url) videoIdxList.push(i); });
    const here = videoIdxList.findIndex(i => posts[i].id === currentId);
    if (here < 0) return;
    const targetIdxInAll = videoIdxList[here + direction];
    if (targetIdxInAll == null) return;
    const targetId = posts[targetIdxInAll].id;
    setActiveVideoPostId(targetId);
    setSwipeTarget(prev => ({ id: targetId, nonce: (prev?.nonce ?? 0) + 1 }));
    flatListRef.current?.scrollToIndex({ index: targetIdxInAll, animated: true, viewPosition: 0 });
  }, [posts]);

  // Boundary guards used to disable the swipe gesture on the first/last
  // video so the FlatList can keep ownership of the fling.
  const videoPostIds = useMemo(() => posts.filter(p => p.video_url).map(p => p.id), [posts]);
  const canSwipeNext = useCallback((id: string) => {
    const i = videoPostIds.indexOf(id);
    return i >= 0 && i < videoPostIds.length - 1;
  }, [videoPostIds]);
  const canSwipeBack = useCallback((id: string) => {
    const i = videoPostIds.indexOf(id);
    return i > 0;
  }, [videoPostIds]);

  const handlePickImage = async () => {
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(t("feed.permission_title"), t("feed.gallery_photo_permission"));
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.85,
      aspect: [16, 9],
      selectionLimit: 5,
    });
    if (!result.canceled && result.assets.length > 0) {
      setPostImageUris(prev => {
        const combined = [...prev, ...result.assets.map(a => a.uri)];
        return combined.slice(0, 5);
      });
    }
  };

  const handlePickVideo = async () => {
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(t("feed.permission_title"), t("feed.gallery_video_permission"));
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Videos,
      allowsEditing: true,
      quality: 1,
      videoMaxDuration: VIDEO_MAX_DURATION_SEC,
    });
    if (!result.canceled && result.assets.length > 0) {
      const asset = result.assets[0];
      const durationSec = (asset.duration ?? 0) / 1000;
      if (durationSec > VIDEO_MAX_DURATION_SEC) {
        Alert.alert(t("feed.video_too_long"), t("feed.video_duration_limit", { duration: VIDEO_DURATION_LABEL }));
        return;
      }
      if (asset.fileSize && asset.fileSize > VIDEO_MAX_BYTES) {
        Alert.alert(t("feed.file_too_large"), t("feed.video_size_limit", { size: VIDEO_SIZE_LABEL }));
        return;
      }
      if (asset.mimeType && !asset.mimeType.startsWith("video/")) {
      Alert.alert(t("feed.invalid_format"), t("feed.invalid_video"));
        return;
      }
      setPostVideoUri(asset.uri);
      setPostImageUris([]);
    }
  };

  const openDrawer = () => {
    setShowHamburger(true);
    Animated.timing(drawerSlide, { toValue: 0, duration: 240, useNativeDriver: true }).start();
  };
  const closeDrawer = () => {
    Animated.timing(drawerSlide, { toValue: -315, duration: 210, useNativeDriver: true }).start(() => setShowHamburger(false));
  };

  const resetPostState = () => {
    setPostContent(""); setPollQuestion(""); setPollOptions(["",""]); setPostImageUris([]); setPostVideoUri(null); setPostPdfUri(null); setPostPdfName(null); setPostLocation(""); setShowLocationInput(false);
  };

  const PDF_MAX_BYTES = 50 * 1024 * 1024; // 50 MB (matches bucket limit)

  const handleOpenPdfMode = async () => {
    setShowCreateMenu(false);
    resetPostState();
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) return;
    const asset = result.assets[0];
    if (asset.size && asset.size > PDF_MAX_BYTES) {
      Alert.alert(t("feed.file_too_large"), t("feed.pdf_size_limit"));
      return;
    }
    setPostPdfUri(asset.uri);
    setPostPdfName(asset.name ?? "documento.pdf");
    setPostMode("pdf");
    setShowCreatePost(true);
  };

  const handleOpenFotoMode = async () => {
    setShowCreateMenu(false);
    resetPostState();
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") { Alert.alert(t("feed.permission_title"), t("feed.gallery_photo_permission")); return; }
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsMultipleSelection: true, quality: 0.85, selectionLimit: 5 });
    if (!result.canceled && result.assets.length > 0) {
      setPostImageUris(result.assets.map(a => a.uri).slice(0, 5));
      setPostMode("foto");
      setShowCreatePost(true);
    }
  };

  const handleOpenVideoMode = async () => {
    setShowCreateMenu(false);
    resetPostState();
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") { Alert.alert(t("feed.permission_title"), t("feed.gallery_video_permission")); return; }
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Videos, allowsEditing: true, quality: 1, videoMaxDuration: VIDEO_MAX_DURATION_SEC });
    if (!result.canceled && result.assets.length > 0) {
      const asset = result.assets[0];
      const durationSec = (asset.duration ?? 0) / 1000;
      if (durationSec > VIDEO_MAX_DURATION_SEC) { Alert.alert(t("feed.video_too_long"), t("feed.video_duration_limit", { duration: VIDEO_DURATION_LABEL })); return; }
      if (asset.fileSize && asset.fileSize > VIDEO_MAX_BYTES) { Alert.alert(t("feed.file_too_large"), t("feed.video_size_limit", { size: VIDEO_SIZE_LABEL })); return; }
      setPostVideoUri(asset.uri);
      setPostMode("video");
      setShowCreatePost(true);
    }
  };

  const handlePublishPost = async () => {
    if (isPostingRef.current) return;
    const content = postMode === "poll" ? pollQuestion : postContent;
    if ((!content.trim() && postImageUris.length === 0 && !postVideoUri && !postPdfUri) || !user?.id) {
      setShowCreatePost(false);
      resetPostState();
      return;
    }
    isPostingRef.current = true;
    setIsPublishing(true);

    const daysMap: Record<string, number> = { "24 horas": 1, "3 dias": 3, "7 dias": 7, "2 semanas": 14 };
    const pollDays = daysMap[pollDuration] ?? 3;
    const pollExpiresAt = new Date(Date.now() + pollDays * 24 * 3600 * 1000).toISOString();
    const pollData = (postMode === "poll" && pollOptions.filter(o => o.trim()).length >= 2)
      ? { options: pollOptions.filter(o => o.trim()).map(t => ({ text: t, votes: 0 })), total_votes: 0, closed: false, expires_at: pollExpiresAt, allow_multiple: pollAllowMultiple }
      : undefined;

    const tempPost: Post = {
      id: `tmp_${Date.now()}`,
      user_id: user.id,
      company_page_id: activeCompany?.id ?? null,
      content: content.trim(),
      image_url: postImageUris[0] ?? null,
      image_urls: postImageUris.length > 0 ? postImageUris : null,
      video_url: postVideoUri ?? null,
      pdf_url: postPdfUri ?? null,
      pdf_name: postPdfName ?? null,
      location: postLocation.trim() || null,
      likes_count: 0, comments_count: 0, shares_count: 0, view_count: 0,
      is_liked: false, is_bookmarked: false,
      created_at: new Date().toISOString(),
      poll: pollData,
      author: {
        id: user.id,
        full_name: profile?.full_name ?? "Você",
        username: profile?.username ?? "",
        avatar_url: profile?.avatar_url ?? null,
        headline: (profile as any)?.headline ?? "",
        plan: profile?.plan ?? "basico",
      },
      company_page: activeCompany
        ? { id: activeCompany.id, name: activeCompany.name, avatar_url: activeCompany.avatar_url ?? null }
        : null,
    };
    setPosts(prev => [tempPost, ...prev]);
    setShowCreatePost(false);

    try {
      // Upload images or video to Supabase Storage before saving
      let uploadedUrls: string[] = [];
      let uploadedVideoUrl: string | null = null;
      let uploadedPdfUrl: string | null = null;
      let uploadedPdfName: string | null = null;
      if (postVideoUri) {
        uploadedVideoUrl = await API.uploadPostVideo(postVideoUri, user.id);
        if (!uploadedVideoUrl) throw new Error("Post video upload failed");
      } else if (postPdfUri) {
        const pdfResult = await API.uploadPostPdf(postPdfUri, user.id);
        if (pdfResult) { uploadedPdfUrl = pdfResult.url; uploadedPdfName = pdfResult.name; }
        else { throw new Error("PDF upload failed"); }
      } else {
        for (const uri of postImageUris) {
          const url = await API.uploadPostImage(uri, user.id);
          if (!url) throw new Error("Post image upload failed");
          uploadedUrls.push(url);
        }
      }

      const saved = await API.createPost({
        user_id: user.id,
        content: content.trim(),
        poll: pollData,
        image_url: uploadedUrls[0] ?? null,
        image_urls: uploadedUrls.length > 0 ? uploadedUrls : null,
        video_url: uploadedVideoUrl ?? null,
        pdf_url: uploadedPdfUrl ?? null,
        pdf_name: uploadedPdfName ?? null,
        location: postLocation.trim() || null,
        company_page_id: activeCompany?.id ?? null,
      });
      if (saved) {
        setPosts(prev => prev.map(p => p.id === tempPost.id ? saved : p));
        API.sendMentionNotifications(content.trim(), user.id, profile?.full_name ?? "Você", saved.id);
      } else {
        setPosts(prev => prev.filter(p => p.id !== tempPost.id));
        Alert.alert(t("feed.publish_error_title"), t("feed.publish_error"));
      }
    } catch {
      setPosts(prev => prev.filter(p => p.id !== tempPost.id));
      Alert.alert(t("feed.publish_error_title"), t("feed.connection_error"));
    } finally {
      resetPostState();
      isPostingRef.current = false;
      setIsPublishing(false);
    }
  };

  const handlePickWineImage = async () => {
    if (Platform.OS !== "web") {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(t("feed.permission_title"), t("feed.gallery_photo_permission"));
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [3, 4],
      quality: 0.9,
    });
    if (!result.canceled && result.assets[0]) {
      setWineImageUri(result.assets[0].uri);
    }
  };

  const handlePublishWine = async () => {
    setShowWineReview(false);
    if (!wineName.trim() || !user?.id) {
      setWineName(""); setWineSafra(""); setWineEan(""); setWineGrape(""); setWineRegion("");
      setWineProducer(""); setWineCountry(""); setWineStars(4); setWineScore(85);
      setSelectedTags([]); setWineHarmonizacao(""); setWineObs(""); setWineImageUri(null);
      return;
    }

    // Build content using canonical wine field prefixes recognized by
    // parseWineContent (PostRichContent.tsx). This guarantees the post is
    // rendered as a structured WineTastingCard in feed and detail screens
    // (and on the web).
    const lines: string[] = [];
    lines.push(`🍷 Degustação: ${wineName.trim()}`);
    if (wineProducer.trim()) lines.push(`🏠 Produtor: ${wineProducer.trim()}`);
    if (wineGrape.trim())    lines.push(`🌿 Uva/Casta: ${wineGrape.trim()}`);
    if (wineSafra.trim())    lines.push(`📅 Safra: ${wineSafra.trim()}`);
    if (wineRegion.trim())   lines.push(`📍 Região: ${wineRegion.trim()}`);
    if (wineCountry.trim())  lines.push(`🌍 País: ${wineCountry.trim()}`);
    if (wineEan.trim())      lines.push(`🏷️ EAN: ${wineEan.trim()}`);
    lines.push(`⭐ Pontuação: ${wineScore}/100`);
    if (selectedTags.length > 0)    lines.push(`📝 Notas: ${selectedTags.join(", ")}`);
    if (wineHarmonizacao.trim())    lines.push(`🍽️ Harmonização: ${wineHarmonizacao.trim()}`);
    if (wineObs.trim())             lines.push(`📝 ${wineObs.trim()}`);
    const content = lines.join("\n");

    let uploadedImageUrl: string | null = null;
    if (wineImageUri) {
      uploadedImageUrl = await API.uploadPostImage(wineImageUri, user.id);
    }

    const tempPost: Post = {
      id: `tmp_${Date.now()}`,
      user_id: user.id,
      company_page_id: activeCompany?.id ?? null,
      content,
      image_url: wineImageUri ?? null,
      image_urls: wineImageUri ? [wineImageUri] : null,
      likes_count: 0, comments_count: 0, shares_count: 0,
      is_liked: false, is_bookmarked: false,
      created_at: new Date().toISOString(),
      author: {
        id: user.id,
        full_name: profile?.full_name ?? "Você",
        username: profile?.username ?? "",
        avatar_url: profile?.avatar_url ?? null,
        headline: (profile as any)?.headline ?? "",
        plan: profile?.plan ?? "basico",
      },
      company_page: activeCompany
        ? { id: activeCompany.id, name: activeCompany.name, avatar_url: activeCompany.avatar_url ?? null }
        : null,
    };
    setPosts(prev => [tempPost, ...prev]);

    try {
      const saved = await API.createPost({
        user_id: user.id,
        content,
        image_url: uploadedImageUrl,
        image_urls: uploadedImageUrl ? [uploadedImageUrl] : null,
        company_page_id: activeCompany?.id ?? null,
      });
      if (saved) {
        setPosts(prev => prev.map(p => p.id === tempPost.id ? saved : p));
        // Save to wine_cellar (is_private=false → contribui para o ranking comunitário por EAN)
        API.addWineEntry({
          user_id: user.id,
          name: wineName.trim(),
          vintage: wineSafra.trim() || null,
          ean: wineEan.trim() || null,
          grape: wineGrape.trim() || null,
          region: wineRegion.trim() || null,
          producer: wineProducer.trim() || null,
          country: wineCountry.trim() || null,
          rating: wineStars,
          score_100: wineScore,
          harmonizacao: wineHarmonizacao.trim() || null,
          notes: wineObs.trim() || null,
          qty: 1,
          status: "consumido",
          is_private: false,
        }).catch(() => { /* silently ignore — post already created */ });
      } else {
        setPosts(prev => prev.filter(p => p.id !== tempPost.id));
        Alert.alert(t("feed.publish_error_title"), t("feed.publish_error"));
      }
    } catch {
      setPosts(prev => prev.filter(p => p.id !== tempPost.id));
      Alert.alert(t("feed.publish_error_title"), t("feed.connection_error"));
    } finally {
      setWineName(""); setWineSafra(""); setWineEan(""); setWineGrape(""); setWineRegion("");
      setWineProducer(""); setWineCountry(""); setWineStars(4); setWineScore(85);
      setSelectedTags([]); setWineHarmonizacao(""); setWineObs(""); setWineImageUri(null);
    }
  };

  const toggleTag = (tag: string) =>
    setSelectedTags((p) => p.includes(tag) ? p.filter((t) => t !== tag) : [...p, tag]);

  const feedHeader = useMemo(() => (
    <>
      {/* Company banner */}
      {activeCompany && (
        <View style={[styles.companyBanner, { backgroundColor: colors.gold + "18", borderBottomColor: colors.gold + "40" }]}>
          <Text style={{ color: colors.gold, fontSize: 13, fontWeight: "700" }}>
            Interagindo como{" "}
            <Text style={{ fontWeight: "800" }}>{activeCompany.name}</Text>
          </Text>
        </View>
      )}

      {/* Top Header */}
      <View style={[styles.header, { paddingTop: topPad + 12, backgroundColor: "#fff", borderBottomColor: colors.border }]}>
        {/* ☰ + logo */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <TouchableOpacity onPress={openDrawer} accessibilityRole="button" accessibilityLabel="Menu" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="menu" size={24} color={colors.navy} />
          </TouchableOpacity>
          <Image
            source={require("@/assets/images/logo_dark.png")}
            style={{ width: 74, height: 32 }}
            contentFit="contain"
          />
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.iconBtn} onPress={() => router.push("/search" as any)} accessibilityRole="button" accessibilityLabel="Buscar">
            <Feather name="search" size={22} color={colors.navy} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => { setUnreadNotifCount(0); router.push("/notificacoes" as any); }}
          >
            <View>
              <Feather name="bell" size={22} color={colors.navy} />
              {unreadNotifCount > 0 && (
                <View style={[styles.notifBadge, { backgroundColor: "#e74c3c" }]}>
                  <Text style={styles.notifBadgeText}>{unreadNotifCount > 9 ? "9+" : unreadNotifCount}</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
          <TouchableOpacity style={styles.plusBtn} onPress={() => setShowCreateMenu(true)} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Adicionar">
            <Feather name="plus" size={20} color="#fff" />
          </TouchableOpacity>
          {/* Avatar → perfil (sem menu) */}
          <TouchableOpacity onPress={() => router.push("/(tabs)/profile" as any)} activeOpacity={0.8}>
            {activeCompany ? (
              activeCompany.avatar_url ? (
                <Avatar uri={activeCompany.avatar_url} name={activeCompany.name} size={34} />
              ) : (
                <View style={[styles.companyAvatar, { backgroundColor: colors.navy }]}>
                  <Text style={[styles.companyAvatarText, { color: colors.gold }]}>{activeCompany.name[0]?.toUpperCase() ?? "E"}</Text>
                </View>
              )
            ) : (
              <Avatar uri={profile?.avatar_url} name={profile?.full_name} size={34} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Stories / Momentos — hidden when 'stories' feature flag is off */}
      {isFlagEnabled("stories") && <StoryBar />}

      {/* Greeting */}
      <View style={[styles.greeting, { backgroundColor: "#fff" }]}>
        <Text style={[styles.greetingTitle, { color: colors.navy }]}>{t("feed.greeting", { name: firstName })}</Text>
        <Text style={[styles.greetingSub, { color: colors.mutedForeground }]}>{t("feed.greeting_sub")}</Text>
      </View>

      {/* Sugestões */}
      {suggestions.length > 0 && (
        <View style={[styles.suggestSection, { backgroundColor: "#fff" }]}>
          <View style={styles.suggestHeader}>
            <Text style={[styles.suggestTitle, { color: colors.navy }]}>{t("feed.suggestions_title")}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestScroll}>
            {suggestions.map((s) => {
              const isPending   = s.connection_status === "pending";
              const isConnected = s.connection_status === "connected";
              const isLoading   = connectingId === s.id;
              return (
                <View key={s.id} style={[styles.suggestCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
                  {/* Avatar */}
                  <TouchableOpacity onPress={() => router.push(`/profile/${s.id}` as any)}>
                    <Avatar uri={s.avatar_url} name={s.full_name ?? "?"} size={52} />
                  </TouchableOpacity>

                  {/* Name — tappable */}
                  <TouchableOpacity onPress={() => router.push(`/profile/${s.id}` as any)}>
                    <Text style={[styles.suggestName, { color: colors.navy }]} numberOfLines={1}>
                      {s.full_name ?? s.username ?? "Usuário"}
                    </Text>
                  </TouchableOpacity>

                  {/* Cargo | Empresa */}
                  <Text
                    style={[styles.suggestRole, { color: colors.mutedForeground, opacity: s.headline ? 1 : 0.4 }]}
                    numberOfLines={2}
                  >
                    {s.headline || "—"}
                  </Text>

                  {/* Match badge */}
                  {s.company_match ? (
                    <View style={[styles.matchBadge, { backgroundColor: "#1a56db18" }]}>
                      <Feather name="briefcase" size={10} color="#1a56db" />
                      <Text style={[styles.matchBadgeText, { color: "#1a56db" }]}>{t("profile.same_company")}</Text>
                    </View>
                  ) : s.match_score > 0 ? (
                    <View style={[styles.matchBadge, { backgroundColor: colors.gold + "18" }]}>
                      <Feather name="zap" size={10} color={colors.gold} />
                      <Text style={[styles.matchBadgeText, { color: colors.gold }]}>{s.match_score} área{s.match_score > 1 ? "s" : ""} em comum</Text>
                    </View>
                  ) : null}

                  {/* Connect / Follow button */}
                  {isConnected ? (
                    <View style={[styles.suggestBtnFilled, { backgroundColor: colors.navy + "14" }]}>
                      <Feather name="check" size={12} color={colors.navy} />
                      <Text style={[styles.suggestBtnFilledText, { color: colors.navy }]}>{t("profile.connected")}</Text>
                    </View>
                  ) : isPending ? (
                    <View style={[styles.suggestBtnFilled, { backgroundColor: colors.border }]}>
                      <Feather name="clock" size={12} color={colors.mutedForeground} />
                      <Text style={[styles.suggestBtnFilledText, { color: colors.mutedForeground }]}>{t("profile.pending")}</Text>
                    </View>
                  ) : (activeCompany || s.is_company) ? (
                    <TouchableOpacity
                      style={[styles.suggestBtnFilled, s.is_following ? { backgroundColor: colors.navy + "18", borderWidth: 1, borderColor: colors.border } : { backgroundColor: colors.gold }]}
                      onPress={() => handleFollowSuggestion(s.id)}
                      disabled={isLoading}
                    >
                      <Feather name={s.is_following ? "check" : "plus"} size={12} color={s.is_following ? colors.navy : "#fff"} />
                      <Text style={[styles.suggestBtnFilledText, { color: s.is_following ? colors.navy : "#fff" }]}>
                        {s.is_following ? t("profile.following") : t("profile.follow")}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.suggestBtnFilled, { backgroundColor: colors.navy }, isLoading && { opacity: 0.6 }]}
                      onPress={() => handleConnect(s.id)}
                      disabled={!!connectingId}
                    >
                      <Feather name="user-plus" size={12} color="#fff" />
                      <Text style={[styles.suggestBtnFilledText, { color: "#fff" }]}>
                        {isLoading ? "..." : t("profile.connect")}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Scroll indicator bar */}
      <View style={[styles.scrollBar, { backgroundColor: colors.border }]}>
        <View style={[styles.scrollBarInner, { backgroundColor: colors.navy }]} />
      </View>
    </>
  ), [
    activeCompany, colors, topPad, profile,
    unreadNotifCount, isFlagEnabled, firstName,
    suggestions, connectingId,
    handleConnect, handleFollowSuggestion,
    router,
  ]);

  if (loading) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        scrollEnabled={false}
        contentContainerStyle={{ paddingTop: 8 }}
      >
        <SkeletonFeed count={5} />
      </ScrollView>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {feedNetworkError && (
        <View style={{ backgroundColor: "#c0392b", paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: "#fff", fontSize: 13, flex: 1 }}>{t("feed.offline_banner")}</Text>
          <TouchableOpacity onPress={() => setFeedNetworkError(false)}>
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "bold", paddingLeft: 12 }}>×</Text>
          </TouchableOpacity>
        </View>
      )}
      <FlatList
        ref={flatListRef}
        style={{ flex: 1, maxWidth: isTablet ? 680 : undefined, alignSelf: isTablet ? "center" : undefined, width: isTablet ? "100%" : undefined }}
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <PostCard
            post={item}
            currentUserId={user?.id}
            isVisible={item.id === activeVideoPostId}
            onUserPlayVideo={setActiveVideoPostId}
            onSwipeNextVideo={(id) => jumpToVideo(id, 1)}
            onSwipeBackVideo={(id) => jumpToVideo(id, -1)}
            canSwipeNextVideo={canSwipeNext(item.id)}
            canSwipeBackVideo={canSwipeBack(item.id)}
            playToken={swipeTarget && swipeTarget.id === item.id ? swipeTarget.nonce : 0}
            isLiking={likingPostIds.has(item.id)}
            onLike={async (id) => {
              if (likingPostIds.has(id)) return;
              const post = posts.find(p => p.id === id);
              if (!post || !user?.id) return;
              const wasLiked = post.is_liked ?? false;
              const prevCount = post.likes_count;
              setLikingPostIds(prev => new Set([...prev, id]));
              setPosts(prev => prev.map(p => p.id === id
                ? { ...p, is_liked: !wasLiked, likes_count: wasLiked ? p.likes_count - 1 : p.likes_count + 1 }
                : p));
              try {
                const ok = await API.toggleLike(id, user.id, wasLiked, activeCompany?.id);
                if (!ok) {
                  setPosts(prev => prev.map(p => p.id === id
                    ? { ...p, is_liked: wasLiked, likes_count: prevCount }
                    : p));
                  Alert.alert(t("common.error"), t("feed.like_error"));
                }
              } catch (e: unknown) {
                setPosts(prev => prev.map(p => p.id === id
                  ? { ...p, is_liked: wasLiked, likes_count: prevCount }
                  : p));
                Alert.alert(t("feed.connection_error_title"), friendlyErrorMessage(e));
              } finally {
                setLikingPostIds(prev => { const s = new Set(prev); s.delete(id); return s; });
              }
            }}
            onReact={async (id, reaction) => {
              if (likingPostIds.has(id)) return;
              const post = posts.find(p => p.id === id);
              if (!post || !user?.id) return;
              const prevReaction = post.reaction_type ?? null;
              const prevIsLiked = post.is_liked ?? false;
              const prevCount = post.likes_count;
              const isSameReaction = prevReaction === reaction;
              const wasLiked = !!(prevIsLiked || prevReaction);
              setLikingPostIds(prev => new Set([...prev, id]));
              setPosts(prev => prev.map(p => {
                if (p.id !== id) return p;
                return {
                  ...p,
                  is_liked: !isSameReaction,
                  reaction_type: isSameReaction ? null : reaction,
                  likes_count: isSameReaction
                    ? Math.max(0, p.likes_count - 1)
                    : wasLiked ? p.likes_count : p.likes_count + 1,
                };
              }));
              try {
                const ok = await API.toggleReaction(id, user.id, reaction, prevReaction, activeCompany?.id);
                if (!ok) {
                  setPosts(prev => prev.map(p =>
                    p.id !== id ? p : { ...p, is_liked: prevIsLiked, reaction_type: prevReaction, likes_count: prevCount }
                  ));
                  Alert.alert(t("common.error"), t("feed.react_error"));
                }
              } catch (e: unknown) {
                setPosts(prev => prev.map(p =>
                  p.id !== id ? p : { ...p, is_liked: prevIsLiked, reaction_type: prevReaction, likes_count: prevCount }
                ));
                Alert.alert(t("feed.connection_error_title"), friendlyErrorMessage(e));
              } finally {
                setLikingPostIds(prev => { const s = new Set(prev); s.delete(id); return s; });
              }
            }}
            onBookmark={(id) => {
              const post = posts.find(p => p.id === id);
              if (!post || !user?.id) return;
              setPosts(prev => prev.map(p => p.id === id ? { ...p, is_bookmarked: !p.is_bookmarked } : p));
              API.toggleBookmark(id, user.id, post.is_bookmarked ?? false);
            }}
            onViewLikes={(id) => {
              const post = posts.find(p => p.id === id);
              if (post) setLikesModalPost({ id, count: post.likes_count });
            }}
            onComment={(id) => router.push(`/post/${id}` as any)}
            onVote={async (id, optionIndex) => {
              if (!user?.id) return;
              const result = await API.voteOnPoll(id, user.id, optionIndex);
              if (!result) return;
              setPosts(prev => prev.map(p => {
                if (p.id !== id || !p.poll) return p;
                return {
                  ...p,
                  poll: {
                    ...p.poll,
                    options: result.options,
                    total_votes: result.total_votes,
                    user_voted_indices: result.indices,
                    user_voted_index: result.indices[0] ?? null,
                    user_votes: result.user_votes,
                  },
                };
              }));
            }}
            onHide={(postId) => {
              setPosts(prev => prev.filter(p => p.id !== postId));
            }}
            onDelete={(postId) => {
              setPosts(prev => prev.filter(p => p.id !== postId));
            }}
            onBlock={(blockedUserId) => {
              setPosts(prev => prev.filter(p => p.user_id !== blockedUserId));
            }}
          />
        )}
        ListHeaderComponent={feedHeader}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              {t("feed.no_posts")}
            </Text>
          </View>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} colors={[colors.gold]} />}
        contentContainerStyle={{ paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
        initialNumToRender={5}
        maxToRenderPerBatch={3}
        windowSize={7}
        removeClippedSubviews={Platform.OS === "android"}
        viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
        onEndReached={loadMorePosts}
        onEndReachedThreshold={0.3}
        // Item heights are dynamic, so a swipe-driven `scrollToIndex` to an
        // unmeasured row can fail. Fall back to an offset estimate and retry.
        onScrollToIndexFailed={(info) => {
          const offset = info.averageItemLength * info.index;
          flatListRef.current?.scrollToOffset({ offset, animated: true });
          setTimeout(() => {
            flatListRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition: 0 });
          }, 200);
        }}
        ListFooterComponent={
          loadingMore ? (
            <View style={{ paddingVertical: 20, alignItems: "center" }}>
              <ActivityIndicator color={colors.gold} size="small" />
            </View>
          ) : null
        }
      />

      {/* ── New Posts Banner ── */}
      {newPosts.length > 0 && (
        <Animated.View
          style={[
            styles.newPostsBanner,
            {
              transform: [{ translateY: newPostsBannerAnim.interpolate({ inputRange: [0, 1], outputRange: [-60, 0] }) }],
              top: topPad + 70,
            },
          ]}
        >
          <TouchableOpacity
            style={[styles.newPostsBannerBtn, { backgroundColor: colors.navy }]}
            onPress={handleShowNewPosts}
            activeOpacity={0.85}
          >
            <Feather name="arrow-up" size={14} color="#fff" />
            <Text style={styles.newPostsBannerText}>
              {newPosts.length === 1 ? t("feed.new_posts", { count: newPosts.length }) : t("feed.new_posts_plural", { count: newPosts.length })}
            </Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ── Create Menu ── */}
      <EventInviteModal visible={eventInvite.visible} onDismiss={eventInvite.dismiss} />
      <Modal visible={showCreateMenu} transparent animationType="fade" onRequestClose={() => setShowCreateMenu(false)}>
        <Pressable style={styles.menuOverlay} onPress={() => setShowCreateMenu(false)}>
          <View style={[styles.createMenu, { backgroundColor: "#fff" }]}>
            {/* Foto */}
            <TouchableOpacity style={styles.createMenuItem} onPress={handleOpenFotoMode}>
              <View style={[styles.createMenuIcon, { backgroundColor: colors.background }]}>
                <Feather name="image" size={20} color={colors.navy} />
              </View>
              <View>
                <Text style={[styles.createMenuTitle, { color: colors.navy }]}>{t("feed.create_photo_title")}</Text>
                <Text style={[styles.createMenuSub, { color: colors.mutedForeground }]}>{t("feed.create_photo_sub")}</Text>
              </View>
            </TouchableOpacity>
            <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />
            {/* Vídeo */}
            <TouchableOpacity style={styles.createMenuItem} onPress={handleOpenVideoMode}>
              <View style={[styles.createMenuIcon, { backgroundColor: colors.background }]}>
                <Feather name="video" size={20} color={colors.navy} />
              </View>
              <View>
                <Text style={[styles.createMenuTitle, { color: colors.navy }]}>{t("feed.create_video_title")}</Text>
                <Text style={[styles.createMenuSub, { color: colors.mutedForeground }]}>{t("feed.create_video_sub")}</Text>
              </View>
            </TouchableOpacity>
            <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />
            {/* PDF */}
            <TouchableOpacity style={styles.createMenuItem} onPress={handleOpenPdfMode}>
              <View style={[styles.createMenuIcon, { backgroundColor: colors.background }]}>
                <Feather name="file-text" size={20} color={colors.navy} />
              </View>
              <View>
                <Text style={[styles.createMenuTitle, { color: colors.navy }]}>Documento PDF</Text>
                <Text style={[styles.createMenuSub, { color: colors.mutedForeground }]}>Compartilhe um PDF com sua rede</Text>
              </View>
            </TouchableOpacity>
            <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />
            {/* Enquete */}
            <TouchableOpacity style={styles.createMenuItem} onPress={() => { setShowCreateMenu(false); resetPostState(); setPostMode("poll"); setShowCreatePost(true); }}>
              <View style={[styles.createMenuIcon, { backgroundColor: colors.background }]}>
                <Feather name="bar-chart-2" size={20} color={colors.navy} />
              </View>
              <View>
                <Text style={[styles.createMenuTitle, { color: colors.navy }]}>{t("feed.create_poll_title")}</Text>
                <Text style={[styles.createMenuSub, { color: colors.mutedForeground }]}>{t("feed.create_poll_sub")}</Text>
              </View>
            </TouchableOpacity>
            <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />
            {/* Avaliação do Vinho */}
            <TouchableOpacity style={styles.createMenuItem} onPress={() => { setShowCreateMenu(false); setShowWineReview(true); }}>
              <View style={[styles.createMenuIcon, { backgroundColor: colors.background }]}>
                <Feather name="tag" size={20} color={colors.gold} />
              </View>
              <View>
                <Text style={[styles.createMenuTitle, { color: colors.navy }]}>{t("feed.create_wine_review_title")}</Text>
                <Text style={[styles.createMenuSub, { color: colors.mutedForeground }]}>{t("feed.create_wine_review_sub")}</Text>
              </View>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

      {/* ── Create Post Modal ── */}
      <Modal visible={showCreatePost} transparent animationType="fade" onRequestClose={() => setShowCreatePost(false)}>
        <Pressable style={styles.postOverlay} onPress={Keyboard.dismiss}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={0}
            style={styles.postModalKav}
          >
          <View style={[styles.postModal, { backgroundColor: "#fff" }]}>
            {/* Header */}
            <View style={[styles.postModalHeader, { borderBottomColor: colors.border }]}>
              <TouchableOpacity onPress={() => setShowCreatePost(false)} accessibilityRole="button" accessibilityLabel="Fechar">
                <Feather name="x" size={20} color={colors.mutedForeground} />
              </TouchableOpacity>
              <Text style={[styles.postModalTitle, { color: colors.navy }]}>
                {postMode === "poll" ? t("feed.post_modal_poll") : postMode === "video" ? t("feed.post_modal_video") : postMode === "pdf" ? t("feed.post_modal_pdf") : t("feed.post_modal_photo")}
              </Text>
              <TouchableOpacity
                style={[styles.publishBtn, { backgroundColor: isPublishing ? colors.gold + "88" : (postMode === "poll" ? (pollQuestion.trim() ? colors.gold : colors.gold + "55") : colors.gold), flexDirection: "row", alignItems: "center", gap: 6 }]}
                onPress={handlePublishPost}
                disabled={isPublishing}
              >
                {isPublishing && <ActivityIndicator size="small" color="#fff" />}
                <Text style={styles.publishBtnText}>{isPublishing ? t("feed.publishing") : t("feed.post_btn")}</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              showsVerticalScrollIndicator={false}
            >
              {/* Author */}
              <View style={styles.postAuthorRow}>
                <Avatar
                  uri={activeCompany ? (activeCompany.avatar_url ?? null) : (profile?.avatar_url ?? null)}
                  name={activeCompany ? activeCompany.name : (profile?.full_name ?? "Você")}
                  size={44}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.postAuthorName, { color: colors.navy }]}>
                    {activeCompany ? activeCompany.name : (profile?.full_name ?? "Você")}
                  </Text>
                  <Text style={[styles.postAuthorRole, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {activeCompany
                      ? (activeCompany.industry ?? "Empresa")
                      : ([profile?.position, profile?.company].filter(Boolean).join(" | ") || profile?.headline || "Membro ibhub")}
                  </Text>
                </View>
              </View>

              {postMode !== "poll" ? (
                <>
                  <MentionInput
                    style={[styles.postInput, { color: colors.foreground }]}
                    placeholder={postMode === "video" ? t("feed.caption_video") : postMode === "pdf" ? "Descreva o documento (opcional)..." : t("feed.caption_photo")}
                    placeholderTextColor={colors.mutedForeground}
                    multiline value={postContent}
                    onChangeText={setPostContent}
                    suggestionsPlacement="above"
                  />
                </>
              ) : (
                <>
                  <TextInput
                    style={[styles.postInput, { color: colors.foreground }]}
                    placeholder={t("feed.poll_question_placeholder_ask")}
                    placeholderTextColor={colors.mutedForeground}
                    multiline value={pollQuestion}
                    onChangeText={setPollQuestion}
                  />
                  <View style={[styles.pollSection, { borderTopColor: colors.border }]}>
                    <View style={styles.pollLabelRow}>
                      <Feather name="bar-chart-2" size={14} color={colors.gold} />
                      <Text style={[styles.pollLabel, { color: colors.gold }]}>{t("feed.poll_options_label")}</Text>
                    </View>
                    {pollOptions.map((opt, i) => (
                      <TextInput key={i} style={[styles.pollOptionInput, { borderColor: colors.border, color: colors.foreground }]} placeholder={t("feed.poll_option", { n: i + 1 })} placeholderTextColor={colors.mutedForeground} value={opt} onChangeText={(v) => { const n = [...pollOptions]; n[i] = v; setPollOptions(n); }} />
                    ))}
                    {pollOptions.length < 15 && (
                      <TouchableOpacity style={styles.addOptionBtn} onPress={() => setPollOptions([...pollOptions, ""])}>
                        <Feather name="plus" size={14} color={colors.gold} />
                        <Text style={[styles.addOptionText, { color: colors.gold }]}>{t("feed.poll_add_option")}</Text>
                      </TouchableOpacity>
                    )}
                    <View style={styles.durationRow}>
                      <Text style={[styles.durationLabel, { color: colors.foreground }]}>{t("feed.duration_label")} </Text>
                      <TouchableOpacity style={[styles.durationSelect, { borderColor: colors.border }]} onPress={() => setDurationOpen(!durationOpen)}>
                        <Text style={[styles.durationText, { color: colors.foreground }]}>{pollDuration}</Text>
                        <Feather name="chevron-down" size={14} color={colors.mutedForeground} />
                      </TouchableOpacity>
                    </View>
                    {durationOpen && (
                      <View style={[styles.durationDropdown, { backgroundColor: "#fff", borderColor: colors.border }]}>
                        {POLL_DURATIONS.map((d) => (
                          <TouchableOpacity key={d} style={[styles.durationItem, { borderBottomColor: colors.border }]} onPress={() => { setPollDuration(d); setDurationOpen(false); }}>
                            <Text style={[styles.durationItemText, { color: colors.foreground }]}>{d}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                  </View>
                  {/* Allow multiple toggle */}
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 2, marginTop: 4 }}>
                    <Text style={{ fontSize: 14, color: colors.foreground }}>{t("feed.allow_multiple")}</Text>
                    <Switch
                      value={pollAllowMultiple}
                      onValueChange={setPollAllowMultiple}
                      trackColor={{ false: colors.border, true: colors.gold }}
                      thumbColor="#fff"
                    />
                  </View>
                </>
              )}
            </ScrollView>

            {/* Location input */}
            {showLocationInput && (
              <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
                <View style={[styles.locationInputRow, { borderColor: colors.border, backgroundColor: colors.background }]}>
                  <Feather name="map-pin" size={15} color={colors.gold} />
                  <TextInput
                    style={[styles.locationInput, { color: colors.foreground }]}
                    placeholder={t("feed.location_placeholder")}
                    placeholderTextColor={colors.mutedForeground}
                    value={postLocation}
                    onChangeText={setPostLocation}
                    returnKeyType="done"
                    maxLength={80}
                  />
                  {postLocation.length > 0 && (
                    <TouchableOpacity onPress={() => setPostLocation("")} accessibilityRole="button" accessibilityLabel="Fechar">
                      <Feather name="x" size={15} color={colors.mutedForeground} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}

            {/* Image previews */}
            {postImageUris.length > 0 && (
              <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {postImageUris.map((uri, idx) => (
                    <View key={uri} style={{ position: "relative" }}>
                      <Image
                        source={{ uri }}
                        style={{ width: 100, height: 100, borderRadius: 10 }}
                        contentFit="cover"
                      />
                      <TouchableOpacity
                        style={{ position: "absolute", top: 4, right: 4, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 12, padding: 3 }}
                        onPress={() => setPostImageUris(prev => prev.filter((_, i) => i !== idx))} accessibilityRole="button" accessibilityLabel="Fechar">
                        <Feather name="x" size={12} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  ))}
                  {postImageUris.length < 5 && (
                    <TouchableOpacity
                      style={[styles.addMoreImgBtn, { borderColor: colors.border }]}
                      onPress={handlePickImage}
            accessibilityRole="button"
            accessibilityLabel="Adicionar"
          >
                      <Feather name="plus" size={24} color={colors.mutedForeground} />
                    </TouchableOpacity>
                  )}
                </ScrollView>
              </View>
            )}

            {/* PDF preview */}
            {postPdfUri && postPdfName && (
              <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }}>
                  <Text style={{ fontSize: 28 }}>📄</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: colors.navy }} numberOfLines={1}>{postPdfName}</Text>
                    <Text style={{ fontSize: 12, color: colors.mutedForeground, marginTop: 2 }}>PDF · pronto para publicar</Text>
                  </View>
                  <TouchableOpacity onPress={() => { setPostPdfUri(null); setPostPdfName(null); }} accessibilityRole="button" accessibilityLabel="Remover PDF">
                    <Feather name="x" size={16} color={colors.mutedForeground} />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Video preview */}
            {postVideoUri && (
              <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
                <View style={{ position: "relative" }}>
                  <VideoPreview uri={postVideoUri} />
                  <TouchableOpacity
                    style={{ position: "absolute", top: 8, right: 8, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 14, padding: 5 }}
                    onPress={() => setPostVideoUri(null)} accessibilityRole="button" accessibilityLabel="Fechar">
                    <Feather name="x" size={14} color="#fff" />
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Toolbar — mode is locked; only location toggle remains */}
            <View style={[styles.postToolbar, { borderTopColor: colors.border }]}>
              {/* Mode badge */}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.gold + "15", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 }}>
                  <Feather
                    name={postMode === "poll" ? "bar-chart-2" : postMode === "video" ? "video" : postMode === "pdf" ? "file-text" : "image"}
                    size={13} color={colors.gold}
                  />
                  <Text style={{ fontSize: 12, fontWeight: "700", color: colors.gold }}>
                    {postMode === "poll" ? t("feed.mode_poll") : postMode === "video" ? t("feed.mode_video") : postMode === "pdf" ? "PDF" : t("feed.mode_photo")}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.toolbarBtn}
                onPress={() => setShowLocationInput(v => !v)}
              >
                <Feather name="map-pin" size={18} color={postLocation.trim() ? colors.gold : colors.foreground} />
                <Text style={[styles.toolbarLabel, { color: postLocation.trim() ? colors.gold : colors.foreground }]}>{t("feed.location_toolbar_label")}</Text>
              </TouchableOpacity>
            </View>
          </View>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>

      {/* ── Wine Review Modal ── */}
      <Modal visible={showWineReview} transparent animationType="slide" onRequestClose={() => setShowWineReview(false)}>
        <View style={styles.wineOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={0}
            style={styles.wineModalKav}
          >
          <View style={[styles.wineModal, { backgroundColor: "#fff" }]}>
            <View style={[styles.postModalHeader, { borderBottomColor: colors.border }]}>
              <TouchableOpacity onPress={() => setShowWineReview(false)} accessibilityRole="button" accessibilityLabel="Fechar">
                <Feather name="x" size={20} color={colors.mutedForeground} />
              </TouchableOpacity>
              <View style={styles.wineHeaderTitle}>
                <MaterialCommunityIcons name="glass-wine" size={14} color={colors.gold} />
                <Text style={[styles.postModalTitle, { color: colors.navy }]}>{t("feed.wine_review_label")}</Text>
              </View>
              <TouchableOpacity style={[styles.publishBtn, { backgroundColor: wineName.trim() ? colors.gold : colors.gold + "55" }]} onPress={handlePublishWine}>
                <Text style={styles.publishBtnText}>{t("feed.post_btn")}</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, rowGap: 16 }} keyboardShouldPersistTaps="handled">
              {/* Author */}
              <View style={styles.postAuthorRow}>
                <Avatar
                  uri={activeCompany ? (activeCompany.avatar_url ?? null) : (profile?.avatar_url ?? null)}
                  name={activeCompany ? activeCompany.name : (profile?.full_name ?? "Você")}
                  size={44}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.postAuthorName, { color: colors.navy }]}>
                    {activeCompany ? activeCompany.name : (profile?.full_name ?? "Você")}
                  </Text>
                  <Text style={[styles.postAuthorRole, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {activeCompany
                      ? (activeCompany.industry ?? "Empresa")
                      : ([profile?.position, profile?.company].filter(Boolean).join(" | ") || profile?.headline || "Membro ibhub")}
                  </Text>
                </View>
              </View>
              {/* Foto do rótulo */}
              {wineImageUri ? (
                <View style={styles.wineImagePreviewWrap}>
                  <Image source={{ uri: wineImageUri }} style={styles.wineImagePreview} contentFit="cover" />
                  <TouchableOpacity
                    style={styles.wineImageRemoveBtn}
                    onPress={() => setWineImageUri(null)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Fechar">
                    <Feather name="x" size={14} color="#fff" />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.wineImageChangeBtn} onPress={handlePickWineImage}>
                    <Feather name="camera" size={13} color="#fff" />
                    <Text style={styles.wineImageChangeBtnText}>Trocar</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.wineImagePlaceholder, { borderColor: colors.border, backgroundColor: colors.background }]}
                  onPress={handlePickWineImage}
                  activeOpacity={0.7}
                >
                  <View style={[styles.wineImagePlaceholderIcon, { backgroundColor: colors.gold + "18" }]}>
                    <Feather name="camera" size={22} color={colors.gold} />
                  </View>
                  <Text style={[styles.wineImagePlaceholderText, { color: colors.navy }]}>{t("feed.wine_photo_add")}</Text>
                  <Text style={[styles.wineImagePlaceholderSub, { color: colors.mutedForeground }]}>{t("feed.wine_photo_optional")}</Text>
                </TouchableOpacity>
              )}

              {/* Nome do vinho */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_name_label")}</Text>
                <TextInput
                  style={[styles.wineInput, { borderColor: colors.border, color: colors.foreground }]}
                  placeholder="Ex: Casillero del Diablo"
                  placeholderTextColor={colors.mutedForeground}
                  value={wineName}
                  onChangeText={setWineName}
                />
              </View>

              {/* Uva + Safra */}
              <View style={styles.wineNameRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_grape_label")}</Text>
                  <TextInput style={[styles.wineNameInput, { borderColor: colors.border, color: colors.foreground }]} placeholder="Ex: Cabernet Sauvignon" placeholderTextColor={colors.mutedForeground} value={wineGrape} onChangeText={setWineGrape} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_vintage_label")}</Text>
                  <TextInput style={[styles.wineNameInput, { borderColor: colors.border, color: colors.foreground }]} placeholder="2020" placeholderTextColor={colors.mutedForeground} value={wineSafra} onChangeText={setWineSafra} keyboardType="number-pad" />
                </View>
              </View>

              {/* EAN */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_ean_label")}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: "#fafaf8", paddingHorizontal: 12 }}>
                  <Feather name="hash" size={18} color={colors.gold} style={{ marginRight: 8 }} />
                  <TextInput
                    style={{ flex: 1, fontSize: 14, color: colors.foreground, paddingVertical: 10 }}
                    placeholder="Ex: 7896123456789 (EAN-13)"
                    placeholderTextColor={colors.mutedForeground}
                    value={wineEan}
                    onChangeText={v => setWineEan(v.replace(/\D/g, "").slice(0, 14))}
                    keyboardType="number-pad"
                    maxLength={14}
                  />
                  {wineEan.length > 0 && (
                    <TouchableOpacity onPress={() => setWineEan("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Fechar">
                      <Feather name="x" size={14} color={colors.mutedForeground} />
                    </TouchableOpacity>
                  )}
                </View>
                <Text style={{ fontSize: 11, color: colors.mutedForeground, marginTop: 4 }}>
                  {t("feed.wine_ean_hint")}
                </Text>
              </View>

              {/* Produtor + País */}
              <View style={styles.wineNameRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_producer_label")}</Text>
                  <TextInput style={[styles.wineNameInput, { borderColor: colors.border, color: colors.foreground }]} placeholder="Ex: Concha y Toro" placeholderTextColor={colors.mutedForeground} value={wineProducer} onChangeText={setWineProducer} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_country_label")}</Text>
                  <TextInput style={[styles.wineNameInput, { borderColor: colors.border, color: colors.foreground }]} placeholder="Ex: Chile" placeholderTextColor={colors.mutedForeground} value={wineCountry} onChangeText={setWineCountry} />
                </View>
              </View>

              {/* Região */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_region_label")}</Text>
                <TextInput
                  style={[styles.wineInput, { borderColor: colors.border, color: colors.foreground }]}
                  placeholder="Ex: Vale Central, Mendoza, Douro..."
                  placeholderTextColor={colors.mutedForeground}
                  value={wineRegion}
                  onChangeText={setWineRegion}
                />
              </View>

              {/* Stars */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_visual_note_label")}</Text>
                <StarRating value={wineStars} onChange={setWineStars} />
              </View>
              {/* Score slider (+ / - buttons) */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_score_label")}</Text>
                <View style={styles.scoreRow}>
                  <View style={[styles.scoreTrack, { backgroundColor: colors.border }]}>
                    <View style={[styles.scoreFill, { backgroundColor: colors.navy, width: `${wineScore}%` as any }]} />
                    <View style={[styles.scoreKnob, { backgroundColor: colors.navy, left: `${wineScore}%` as any }]} />
                  </View>
                  <Text style={[styles.scoreValue, { color: colors.gold }]}>{wineScore}</Text>
                </View>
                <View style={styles.scoreBtns}>
                  <TouchableOpacity style={[styles.scoreBtn, { borderColor: colors.border }]} onPress={() => setWineScore((s) => Math.max(0, s - 5))} accessibilityRole="button" accessibilityLabel="Diminuir pontuação">
                    <Feather name="minus" size={14} color={colors.foreground} />
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.scoreBtn, { borderColor: colors.border }]} onPress={() => setWineScore((s) => Math.min(100, s + 5))} accessibilityRole="button" accessibilityLabel="Adicionar">
                    <Feather name="plus" size={14} color={colors.foreground} />
                  </TouchableOpacity>
                </View>
              </View>
              {/* Tags */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_sensory_tags_label")}</Text>
                <View style={styles.tagChips}>
                  {SENSORY_TAGS.map((tag) => (
                    <TouchableOpacity key={tag} style={[styles.tagChip, { borderColor: selectedTags.includes(tag) ? colors.gold : colors.border, backgroundColor: selectedTags.includes(tag) ? colors.gold + "14" : "#fff" }]} onPress={() => toggleTag(tag)}>
                      <Text style={[styles.tagChipText, { color: selectedTags.includes(tag) ? colors.gold : colors.foreground }]}>{tag}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              {/* Harmonização */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_harmonizacao_label")}</Text>
                <TextInput style={[styles.wineInput, { borderColor: colors.border, color: colors.foreground }]} placeholder={t("feed.wine_harmonizacao_placeholder")} placeholderTextColor={colors.mutedForeground} value={wineHarmonizacao} onChangeText={setWineHarmonizacao} />
              </View>
              {/* Observações */}
              <View>
                <Text style={[styles.wineFieldLabel, { color: colors.mutedForeground }]}>{t("feed.wine_obs_label")}</Text>
                <TextInput style={[styles.wineTextarea, { borderColor: colors.border, color: colors.foreground }]} placeholder={t("feed.wine_obs_placeholder")} placeholderTextColor={colors.mutedForeground} value={wineObs} onChangeText={setWineObs} multiline textAlignVertical="top" />
              </View>
            </ScrollView>
          </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* ── Hamburger Drawer ── */}
      <Modal visible={showHamburger} transparent animationType="none" statusBarTranslucent onRequestClose={closeDrawer}>
        <View style={{ flex: 1, flexDirection: "row" }}>
          <Animated.View style={[styles.drawer, { backgroundColor: "#fff", transform: [{ translateX: drawerSlide }] }]}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>

              {/* ── Identidade ── */}
              <View style={[styles.drawerHeader, { paddingTop: topPad + 16, borderBottomColor: colors.border }]}>
                <TouchableOpacity onPress={() => { closeDrawer(); setTimeout(() => router.push("/(tabs)/profile" as any), 220); }} activeOpacity={0.8}>
                  {activeCompany ? (
                    activeCompany.avatar_url
                      ? <Avatar uri={activeCompany.avatar_url} name={activeCompany.name} size={50} />
                      : <View style={[styles.companyAvatarLg, { backgroundColor: colors.navyMid }]}><Text style={[styles.companyAvatarTextLg, { color: colors.gold }]}>{activeCompany.name[0]?.toUpperCase() ?? "E"}</Text></View>
                  ) : <Avatar uri={profile?.avatar_url} name={profile?.full_name} size={50} />}
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerUserName, { color: colors.navy }]} numberOfLines={1}>
                    {activeCompany ? activeCompany.name : (profile?.full_name ?? "Você")}
                  </Text>
                  <Text style={[styles.drawerUserSub, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {activeCompany
                      ? (activeCompany.industry ?? "Página empresarial")
                      : ([profile?.position, profile?.company].filter(Boolean).join(" · ") || "Membro ibhub")}
                  </Text>
                </View>
                <TouchableOpacity onPress={closeDrawer} style={{ padding: 6 }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Feather name="x" size={20} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>

              {/* ── EXPLORAR ── */}
              <Text style={[styles.drawerSectionHeader, { color: colors.mutedForeground }]}>EXPLORAR</Text>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/artigos" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="file-text" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>{t("articles.title")}</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>{t("articles.drawer_subtitle")}</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/(tabs)/wine-ranking" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: "#7c2d1210" }]}><MaterialCommunityIcons name="glass-wine" size={19} color="#7c2d12" /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Avaliações de Vinhos</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Notas e rankings da comunidade</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push({ pathname: "/(tabs)/notifications", params: { tab: "eventos" } } as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="calendar" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Eventos</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Feiras e degustações</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push({ pathname: "/(tabs)/notifications", params: { tab: "vagas" } } as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="briefcase" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Vagas</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Oportunidades no setor</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push({ pathname: "/(tabs)/notifications", params: { tab: "market" } } as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="bar-chart-2" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Market</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Vinhos e importadores</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>

              {/* ── COMUNIDADE ── */}
              <View style={[styles.drawerDivider, { backgroundColor: colors.border }]} />
              <Text style={[styles.drawerSectionHeader, { color: colors.mutedForeground }]}>COMUNIDADE</Text>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/groups" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="users" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Grupos</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Comunidades temáticas</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/conexoes" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="link-2" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Conexões</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Sua rede de contatos</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/referral-ranking" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="award" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Indicações</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Programa de referral</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>

              {/* ── MEU ESPAÇO ── */}
              <View style={[styles.drawerDivider, { backgroundColor: colors.border }]} />
              <Text style={[styles.drawerSectionHeader, { color: colors.mutedForeground }]}>MEU ESPAÇO</Text>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/certifications" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="award" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Certificações</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Seus diplomas e cursos</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/analytics" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="trending-up" size={18} color={colors.navy} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>Analytics</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Métricas do seu perfil</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>

              {/* ── MINHAS CONTAS ── */}
              <View style={[styles.drawerDivider, { backgroundColor: colors.border }]} />
              <Text style={[styles.drawerSectionHeader, { color: colors.mutedForeground }]}>MINHAS CONTAS</Text>
              <TouchableOpacity
                style={[styles.drawerRow, activeCompany === null && { backgroundColor: colors.background }]}
                onPress={() => { setActiveCompany(null); closeDrawer(); }}
              >
                <Avatar uri={profile?.avatar_url} name={profile?.full_name} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>{profile?.full_name ?? t("feed.my_profile")}</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>{t("feed.account_personal_label")}</Text>
                </View>
                {activeCompany === null && <View style={[styles.onlineDot, { backgroundColor: "#22c55e" }]} />}
              </TouchableOpacity>
              {companyPages.map((page) => (
                <TouchableOpacity
                  key={page.id}
                  style={[styles.drawerRow, activeCompany?.id === page.id && { backgroundColor: colors.background }]}
                  onPress={() => { setActiveCompany({ id: page.id, name: page.name, avatar_url: page.avatar_url, industry: page.industry, role: page.userRole ?? "owner" }); closeDrawer(); }}
                >
                  {page.avatar_url
                    ? <Avatar uri={page.avatar_url} name={page.name} size={40} />
                    : <View style={[styles.companyAvatarLg, { backgroundColor: colors.navyMid }]}><Text style={[styles.companyAvatarTextLg, { color: colors.gold }]}>{page.name[0]?.toUpperCase() ?? "E"}</Text></View>}
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.drawerRowLabel, { color: colors.navy }]}>{page.name}</Text>
                    <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>
                      {page.userRole && page.userRole !== "owner" ? page.userRole.charAt(0).toUpperCase() + page.userRole.slice(1) : page.industry ?? "Página empresarial"}
                    </Text>
                  </View>
                  {activeCompany?.id === page.id && <View style={[styles.onlineDot, { backgroundColor: "#22c55e" }]} />}
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={styles.drawerRow} onPress={() => { closeDrawer(); setTimeout(() => router.push("/my-companies" as any), 220); }}>
                <View style={[styles.drawerRowIcon, { backgroundColor: colors.background }]}><Feather name="briefcase" size={18} color={colors.gold} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerRowLabel, { color: colors.gold }]}>{t("feed.account_manage_pages")}</Text>
                  <Text style={[styles.drawerRowSub, { color: colors.mutedForeground }]}>Páginas e empresas</Text>
                </View>
                <Feather name="chevron-right" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>

            </ScrollView>
          </Animated.View>

          {/* Fechar ao tocar fora */}
          <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.38)" }} onPress={closeDrawer} />
        </View>
      </Modal>

      {/* Likes modal (quem curtiu) */}
      <LikesModal
        postId={likesModalPost?.id ?? null}
        likesCount={likesModalPost?.count ?? 0}
        visible={!!likesModalPost}
        onClose={() => setLikesModalPost(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container:          { flex: 1 },
  loadingView:        { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyContainer:     { alignItems: "center", justifyContent: "center", paddingVertical: 48, paddingHorizontal: 32 },
  emptyText:          { fontSize: 15, textAlign: "center", lineHeight: 22 },
  companyBanner:      { paddingVertical: 8, paddingHorizontal: 16, alignItems: "center", borderBottomWidth: 1 },
  header:             { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1 },
  brandText:          { fontSize: 22, fontWeight: "900", letterSpacing: -0.5 },
  headerActions:      { flexDirection: "row", alignItems: "center", gap: 4 },
  iconBtn:            { padding: 6 },
  notifBadge:         { position: "absolute", top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  notifBadgeText:     { color: "#fff", fontSize: 9, fontWeight: "800" },
  plusBtn:            { width: 34, height: 34, borderRadius: 17, backgroundColor: "#c9a84c", alignItems: "center", justifyContent: "center", marginHorizontal: 2 },
  companyAvatar:      { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  companyAvatarText:  { fontSize: 14, fontWeight: "800" },
  storiesWrap:        { paddingVertical: 12, borderBottomWidth: 1 },
  storiesScroll:      { paddingHorizontal: 16, gap: 12 },
  storyItem:          { alignItems: "center", gap: 4 },
  storyCircle:        { width: 58, height: 58, borderRadius: 29, borderWidth: 1.5, alignItems: "center", justifyContent: "center", backgroundColor: "#f8f8f8" },
  storyLabel:         { fontSize: 11 },
  greeting:           { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  greetingTitle:      { fontSize: 22, fontWeight: "800" },
  greetingSub:        { fontSize: 14, marginTop: 2 },
  suggestSection:      { paddingTop: 12, paddingBottom: 14 },
  suggestHeader:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 12 },
  suggestTitle:        { fontSize: 14, fontWeight: "800" },
  suggestScroll:       { paddingHorizontal: 16, gap: 10 },
  suggestCard:         { width: 128, borderRadius: 14, borderWidth: 1, padding: 12, alignItems: "center", gap: 6 },
  suggestName:         { fontSize: 12.5, fontWeight: "700", textAlign: "center" },
  suggestRole:         { fontSize: 10.5, textAlign: "center", lineHeight: 14 },
  matchBadge:          { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  matchBadgeText:      { fontSize: 9.5, fontWeight: "700" },
  suggestBtnFilled:    { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 20, marginTop: 2 },
  suggestBtnFilledText:{ fontSize: 11, fontWeight: "700" },
  scrollBar:          { height: 3, marginHorizontal: 16, borderRadius: 2, marginBottom: 8 },
  scrollBarInner:     { height: 3, width: "40%", borderRadius: 2 },
  menuOverlay:        { flex: 1, backgroundColor: "rgba(0,0,0,0.3)", justifyContent: "flex-start", alignItems: "flex-end", paddingTop: 100, paddingRight: 16 },
  createMenu:         { width: 240, borderRadius: 14, overflow: "hidden", shadowOpacity: 0.12, shadowOffset: { width: 0, height: 4 }, shadowRadius: 12, elevation: 8 },
  createMenuItem:     { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  createMenuIcon:     { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  createMenuTitle:    { fontSize: 15, fontWeight: "700" },
  createMenuSub:      { fontSize: 12, marginTop: 2 },
  menuDivider:        { height: 1 },
  // Create post modal
  postOverlay:        { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center", padding: 16 },
  postModalKav:       { width: "100%", maxWidth: 420, alignItems: "center" },
  postModal:          { width: "100%", maxWidth: 420, borderRadius: 16, maxHeight: "85%", overflow: "hidden" },
  postModalHeader:    { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  postModalTitle:     { fontSize: 16, fontWeight: "700" },
  publishBtn:         { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 20 },
  publishBtnText:     { color: "#fff", fontWeight: "700", fontSize: 14 },
  postAuthorRow:      { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, paddingBottom: 8 },
  postAvatar:         { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  postAvatarText:     { fontSize: 18, fontWeight: "800" },
  postAuthorName:     { fontSize: 15, fontWeight: "700" },
  postAuthorRole:     { fontSize: 12, marginTop: 1 },
  postInput:          { fontSize: 15, lineHeight: 22, paddingHorizontal: 16, paddingBottom: 8, minHeight: 80 },
  charCounter:        { fontSize: 12, paddingHorizontal: 16, paddingBottom: 8 },
  postToolbar:        { flexDirection: "row", borderTopWidth: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  toolbarBtn:         { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  toolbarLabel:       { fontSize: 13, fontWeight: "600" },
  pollSection:        { borderTopWidth: 1, padding: 16, gap: 10 },
  pollLabelRow:       { flexDirection: "row", alignItems: "center", gap: 6 },
  pollLabel:          { fontSize: 12, fontWeight: "800", letterSpacing: 0.5 },
  pollOptionInput:    { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14 },
  addOptionBtn:       { flexDirection: "row", alignItems: "center", gap: 6 },
  addOptionText:      { fontSize: 14, fontWeight: "600" },
  durationRow:        { flexDirection: "row", alignItems: "center", gap: 8 },
  durationLabel:      { fontSize: 14 },
  durationSelect:     { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  durationText:       { fontSize: 14 },
  durationDropdown:   { borderRadius: 8, borderWidth: 1, overflow: "hidden" },
  durationItem:       { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1 },
  durationItemText:   { fontSize: 14 },
  // New posts banner
  newPostsBanner:     { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 100 },
  newPostsBannerBtn:  { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 30, shadowColor: "#000", shadowOpacity: 0.18, shadowOffset: { width: 0, height: 3 }, shadowRadius: 8, elevation: 8 },
  newPostsBannerText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  // Location input
  locationInputRow:   { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  locationInput:      { flex: 1, fontSize: 14 },
  // Add more image button
  addMoreImgBtn:      { width: 100, height: 100, borderRadius: 10, borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
  // Wine review modal
  wineOverlay:        { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end", alignItems: "center" },
  wineModalKav:       { width: "100%", maxWidth: 520, flex: 1, justifyContent: "flex-end" },
  wineModal:          { borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "92%", overflow: "hidden", flex: 1 },
  wineHeaderTitle:    { flexDirection: "row", alignItems: "center", gap: 6 },
  wineFieldLabel:     { fontSize: 11, fontWeight: "700", letterSpacing: 0.5, marginBottom: 8 },
  wineNameRow:        { flexDirection: "row", gap: 8 },
  wineNameInput:      { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14 },
  wineImagePlaceholder:     { borderWidth: 1.5, borderStyle: "dashed", borderRadius: 12, paddingVertical: 20, alignItems: "center", gap: 8 },
  wineImagePlaceholderIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  wineImagePlaceholderText: { fontSize: 14, fontWeight: "700" },
  wineImagePlaceholderSub:  { fontSize: 12 },
  wineImagePreviewWrap:     { borderRadius: 12, overflow: "hidden", position: "relative", height: 200 },
  wineImagePreview:         { width: "100%", height: "100%" },
  wineImageRemoveBtn:       { position: "absolute", top: 8, right: 8, backgroundColor: "rgba(0,0,0,0.55)", width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  wineImageChangeBtn:       { position: "absolute", bottom: 8, right: 8, backgroundColor: "rgba(0,0,0,0.55)", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  wineImageChangeBtnText:   { color: "#fff", fontSize: 12, fontWeight: "600" },
  scoreRow:           { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  scoreTrack:         { flex: 1, height: 6, borderRadius: 3, overflow: "hidden", position: "relative" },
  scoreFill:          { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 3 },
  scoreKnob:          { position: "absolute", width: 14, height: 14, borderRadius: 7, top: -4, marginLeft: -7 },
  scoreValue:         { fontSize: 18, fontWeight: "800", width: 36, textAlign: "right" },
  scoreBtns:          { flexDirection: "row", gap: 8 },
  scoreBtn:           { flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1, width: 36, height: 36, borderRadius: 8 },
  tagChips:           { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tagChip:            { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16 },
  tagChipText:        { fontSize: 13 },
  wineInput:          { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14 },
  wineTextarea:       { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, height: 80 },
  // Hamburger drawer
  drawer:             { width: 315, height: "100%", shadowColor: "#000", shadowOpacity: 0.18, shadowOffset: { width: 4, height: 0 }, shadowRadius: 16, elevation: 12 },
  drawerHeader:       { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  drawerUserName:     { fontSize: 16, fontWeight: "700" },
  drawerUserSub:      { fontSize: 12, marginTop: 1 },
  drawerSectionHeader:{ fontSize: 11, fontWeight: "700", letterSpacing: 0.8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  drawerRow:          { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  drawerRowIcon:      { width: 38, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  drawerRowLabel:     { fontSize: 15, fontWeight: "600" },
  drawerRowSub:       { fontSize: 12, marginTop: 1 },
  drawerDivider:      { height: 1, marginTop: 6 },
  // Shared
  companyAvatarLg:    { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  companyAvatarTextLg:{ fontSize: 16, fontWeight: "800" },
  onlineDot:          { width: 10, height: 10, borderRadius: 5 },
});

export { TabErrorBoundary as ErrorBoundary } from "@/components/TabErrorBoundary";
