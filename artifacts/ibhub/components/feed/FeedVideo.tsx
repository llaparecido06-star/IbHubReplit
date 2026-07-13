import { useEventListener } from "expo";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Dimensions,
  PanResponder,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import { Feather } from "@/components/ui/Icon";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");
// Cap portrait videos at 72 % of screen height — tall enough to feel immersive,
// short enough that the card below remains visible during scroll.
const DEFAULT_MAX_HEIGHT = Math.round(SCREEN_H * 0.72);
const GOLD = "#c9a84c";

function fmtTime(s: number) {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export interface FeedVideoProps {
  uri: string;
  isVisible?: boolean;
  width?: number;
  maxHeight?: number;
  startMuted?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  /**
   * Called when the user manually starts playback. The parent feed should
   * promote this video to the active one so other videos pause.
   */
  onUserPlay?: () => void;
  /**
   * Reels-style vertical swipe navigation. When the user flings up the feed
   * should jump to the next video post; when they fling down, the previous.
   * Pass `undefined` to disable the gesture (e.g. on the first/last video).
   */
  onSwipeNext?: () => void;
  onSwipeBack?: () => void;
  /**
   * Bumped by the parent feed each time the user swipes to a new video. When
   * this video is the active one and the token changes we force playback,
   * even if the user had previously paused this specific video.
   */
  playToken?: number;
}

export function FeedVideo({
  uri,
  isVisible = true,
  width = SCREEN_W,
  maxHeight,
  startMuted = true,
  containerStyle,
  onUserPlay,
  onSwipeNext,
  onSwipeBack,
  playToken = 0,
}: FeedVideoProps) {
  const { height: screenH } = useWindowDimensions();
  const effectiveMaxHeight = maxHeight ?? Math.round(screenH * 0.72);
  const [aspectRatio, setAspectRatio] = useState<number>(16 / 9);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(startMuted);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [barWidth, setBarWidth] = useState(0);
  const controlsAnim = useRef(new Animated.Value(1)).current;
  const controlsShown = useRef(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoViewRef = useRef<VideoView>(null);

  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.muted = startMuted;
  });

  // Once the user explicitly pauses, don't let scroll-driven auto-play
  // restart the video until they tap play again.
  const userPausedRef = useRef(false);

  useEffect(() => {
    if (isVisible) {
      if (!userPausedRef.current) player.play();
    } else {
      player.pause();
      // Reset to the start so the next time the video scrolls back into
      // view (or another user takes over) it begins fresh.
      try { player.currentTime = 0; } catch { /* not yet ready */ }
    }
  }, [isVisible, player]);

  // Pause when the app is backgrounded; resume according to visibility +
  // user-pause preference when it returns to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        if (isVisible && !userPausedRef.current) {
          try { player.play(); } catch { /* not yet ready */ }
        }
      } else {
        try { player.pause(); } catch { /* not yet ready */ }
      }
    });
    return () => sub.remove();
  }, [isVisible, player]);

  // Pause when the user switches to a different tab in the Tab Navigator.
  // AppState stays "active" during tab switches so we need a separate hook.
  useFocusEffect(
    useCallback(() => {
      // Screen gained focus — let the isVisible effect handle play resumption.
      return () => {
        // Screen lost focus — immediately pause and reset mute to the start
        // state so the next visit begins muted (autoplay policy compliant).
        try {
          player.pause();
          player.muted = true;
          setMuted(true);
        } catch { /* player not yet ready */ }
      };
    }, [player]),
  );

  useEventListener(player, "playingChange", ({ isPlaying }) => setPlaying(isPlaying));
  useEventListener(player, "mutedChange", (e) => setMuted(e.muted));
  useEventListener(player, "videoTrackChange", ({ videoTrack }) => {
    const size = videoTrack?.size;
    if (size && size.width > 0 && size.height > 0) {
      setAspectRatio(size.width / size.height);
    }
  });

  useEffect(() => {
    const id = setInterval(() => {
      setCurrentTime(player.currentTime);
      if (!duration && player.duration > 0) setDuration(player.duration);
    }, 250);
    return () => clearInterval(id);
  }, [player, duration]);

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      Animated.timing(controlsAnim, { toValue: 0, duration: 300, useNativeDriver: true }).start();
      controlsShown.current = false;
    }, 3000);
  }, [controlsAnim]);

  const showAndSchedule = useCallback(() => {
    controlsShown.current = true;
    Animated.timing(controlsAnim, { toValue: 1, duration: 150, useNativeDriver: true }).start();
    scheduleHide();
  }, [controlsAnim, scheduleHide]);

  useEffect(() => {
    scheduleHide();
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, [scheduleHide]);

  const togglePlay = useCallback(() => {
    if (player.playing && player.muted) {
      // Video is autoplaying muted — first deliberate tap should unmute,
      // not pause. This avoids the "pause then play to hear audio" pattern.
      player.muted = false;
      setMuted(false);
    } else if (player.playing) {
      userPausedRef.current = true;
      player.pause();
    } else {
      // Not playing — start fresh with audio enabled.
      userPausedRef.current = false;
      player.muted = false;
      setMuted(false);
      player.play();
      onUserPlay?.();
    }
    showAndSchedule();
  }, [player, showAndSchedule, onUserPlay]);

  const toggleMute = useCallback(() => {
    player.muted = !player.muted;
    showAndSchedule();
  }, [player, showAndSchedule]);

  const handleSeek = useCallback((event: { nativeEvent: { locationX: number } }) => {
    if (!barWidth || !duration) return;
    const ratio = Math.max(0, Math.min(1, event.nativeEvent.locationX / barWidth));
    player.seekBy(ratio * duration - player.currentTime);
    showAndSchedule();
  }, [barWidth, duration, player, showAndSchedule]);

  const handlePress = useCallback(() => {
    if (!controlsShown.current) showAndSchedule();
    else togglePlay();
  }, [showAndSchedule, togglePlay]);

  // Reels-style vertical swipe. Only intercept clear vertical flings so the
  // outer FlatList still owns ordinary scrolls and inner taps still toggle
  // play/pause. We only claim the gesture when there is actually a target to
  // swipe to in the chosen direction, otherwise we let the FlatList scroll.
  const swipeNextRef = useRef(onSwipeNext);
  const swipeBackRef = useRef(onSwipeBack);
  useEffect(() => {
    swipeNextRef.current = onSwipeNext;
    swipeBackRef.current = onSwipeBack;
  }, [onSwipeNext, onSwipeBack]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (Math.abs(g.dy) <= 25) return false;
        if (Math.abs(g.vy) <= 0.6) return false;
        if (Math.abs(g.dy) <= Math.abs(g.dx) * 1.5) return false;
        const wantsNext = g.dy < 0;
        return wantsNext ? !!swipeNextRef.current : !!swipeBackRef.current;
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy < -40 || g.vy < -0.6) swipeNextRef.current?.();
        else if (g.dy > 40 || g.vy > 0.6) swipeBackRef.current?.();
      },
    }),
  ).current;

  // Force playback when the parent feed tells us a swipe just landed on this
  // video (active + token changed). Clears any sticky "user paused" state so
  // the next video always plays after a swipe — Reels semantics.
  const lastPlayTokenRef = useRef(playToken);
  useEffect(() => {
    if (playToken !== lastPlayTokenRef.current && playToken !== 0 && isVisible) {
      userPausedRef.current = false;
      try { player.play(); } catch { /* not yet ready */ }
    }
    lastPlayTokenRef.current = playToken;
  }, [playToken, isVisible, player]);

  // Choose a display aspect ratio that's optimised for the actual video
  // orientation, regardless of the exact recorded ratio.
  //   Portrait (9:16, 3:4, etc.) → show as Instagram-style 4:5
  //   Landscape / square (16:9, 4:3, 1:1, etc.) → show as widescreen 16:9
  // `contentFit="cover"` fills the frame completely so there are no black bars.
  const isPortrait = aspectRatio < 1;
  const displayRatio = isPortrait ? 4 / 5 : 16 / 9;
  const containerHeight = Math.min(width / displayRatio, effectiveMaxHeight);
  const fillWidth = duration > 0 ? (currentTime / duration) * barWidth : 0;

  return (
    <View
      {...panResponder.panHandlers}
      style={[styles.container, { width, height: containerHeight }, containerStyle]}
    >
      <VideoView
        ref={videoViewRef}
        player={player}
        contentFit="cover"
        style={styles.video}
        nativeControls={false}
        allowsFullscreen
      />

      <TouchableOpacity
        style={StyleSheet.absoluteFillObject}
        activeOpacity={1}
        onPress={handlePress}
      >
        <Animated.View style={[StyleSheet.absoluteFillObject, { opacity: controlsAnim }]}>
          {/* Center overlay: play button when paused, unmute cue when autoplay-muted */}
          {!playing && (
            <View style={styles.centerOverlay}>
              <View style={styles.playBtn}>
                <Feather name="play" size={26} color="#fff" />
              </View>
            </View>
          )}
          {playing && muted && (
            <View style={styles.centerOverlay} pointerEvents="none">
              <View style={[styles.playBtn, styles.unmuteBtn]}>
                <Feather name="volume-x" size={22} color="#fff" />
                <Text style={styles.unmuteTxt}>Toque para ativar o som</Text>
              </View>
            </View>
          )}

          <LinearGradient
            colors={["transparent", "rgba(0,0,0,0.7)"]}
            style={styles.controlsBar}
            pointerEvents="box-none"
          >
            <TouchableOpacity
              activeOpacity={1}
              style={styles.progressHit}
              onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
              onPress={handleSeek}
            >
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: fillWidth }]} />
              </View>
            </TouchableOpacity>

            <View style={styles.buttonsRow}>
              {/* When autoplaying muted the button unmutes; otherwise toggles play/pause */}
              <TouchableOpacity onPress={togglePlay} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}>
                <Feather
                  name={playing && muted ? "volume-2" : playing ? "pause" : "play"}
                  size={16}
                  color="#fff"
                />
              </TouchableOpacity>
              <TouchableOpacity onPress={toggleMute} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}>
                <Feather name={muted ? "volume-x" : "volume-2"} size={16} color="#fff" />
              </TouchableOpacity>
              <Text style={styles.timeText}>{fmtTime(currentTime)} / {fmtTime(duration)}</Text>
              <TouchableOpacity
                onPress={() => { videoViewRef.current?.enterFullscreen(); showAndSchedule(); }}
                hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
              >
                <Feather name="maximize" size={16} color="#fff" />
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </Animated.View>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={toggleMute}
        style={styles.muteBadge}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Feather name={muted ? "volume-x" : "volume-2"} size={14} color="#fff" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
    backgroundColor: "#000",
    width: "100%",
  },
  video: {
    width: "100%",
    height: "100%",
  },
  centerOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  playBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 4,
  },
  unmuteBtn: {
    width: "auto",
    height: "auto",
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: "row",
    gap: 8,
  },
  unmuteTxt: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },
  controlsBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 24,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  progressHit: {
    paddingVertical: 8,
    marginBottom: 2,
  },
  progressTrack: {
    height: 3,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.35)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: GOLD,
    borderRadius: 3,
  },
  buttonsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  timeText: {
    color: "#fff",
    fontSize: 11,
    flex: 1,
    fontVariant: ["tabular-nums"],
  },
  muteBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
});
