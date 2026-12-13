import { useAudioPlayer } from "expo-audio";
import { useVideoPlayer, VideoView } from "expo-video";
import { SpeakerSimpleHigh, SpeakerSimpleSlash } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleProp, View, ViewStyle } from "react-native";

import { makeStyles, radius, spacing } from "@/src/theme";

// Feed video: autoplays muted + looping while the card is the active viewport item.
// If a music preview URL is attached, the track plays instead of the video's own audio.
// If trimStart/trimEnd are set, only that section plays (loops within the kept range).
export function FeedVideo({
  uri,
  active,
  style,
  musicUrl,
  trimStart,
  trimEnd,
}: {
  uri?: string;
  active: boolean;
  style?: StyleProp<ViewStyle>;
  musicUrl?: string;
  trimStart?: number | null;
  trimEnd?: number | null;
}) {
  const styles = useStyles();
  const [muted, setMuted] = useState(true);
  const hasMusic = !!musicUrl;
  const hasTrim = trimStart != null && trimEnd != null && trimEnd > trimStart;
  const loopTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const player = useVideoPlayer(uri ?? "", (p) => {
    p.loop = !hasTrim;
    p.muted = true;
  });

  const music = useAudioPlayer(hasMusic ? { uri: musicUrl! } : null);

  useEffect(() => {
    try {
      if (active) {
        if (hasTrim) {
          try { player.currentTime = trimStart!; } catch { /* not ready */ }
        }
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // released during navigation
    }
    if (hasMusic) {
      try {
        music.loop = true;
        if (active && !muted) music.play();
        else music.pause();
      } catch {
        // released
      }
    }
  }, [active, player, music, hasMusic, muted, hasTrim, trimStart]);

  // Manual loop within the trimmed range.
  useEffect(() => {
    if (loopTimer.current) { clearInterval(loopTimer.current); loopTimer.current = null; }
    if (!hasTrim || !active) return;
    loopTimer.current = setInterval(() => {
      try {
        const t = player.currentTime;
        if (t >= trimEnd! - 0.1 || t < trimStart! - 0.1) player.currentTime = trimStart!;
      } catch {
        // released
      }
    }, 250);
    return () => {
      if (loopTimer.current) { clearInterval(loopTimer.current); loopTimer.current = null; }
    };
  }, [hasTrim, active, player, trimStart, trimEnd]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (hasMusic) {
      if (next) music.pause();
      else music.play();
    } else {
      player.muted = next;
      if (!next) player.play();
    }
  };

  return (
    <View style={style}>
      <VideoView player={player} style={StyleSheetFill()} contentFit="contain" nativeControls={false} allowsFullscreen={false} />
      <Pressable testID="video-mute-toggle" onPress={toggleMute} style={styles.muteBtn} hitSlop={8}>
        {muted ? <SpeakerSimpleSlash size={16} color="#FFFFFF" weight="fill" /> : <SpeakerSimpleHigh size={16} color="#FFFFFF" weight="fill" />}
      </Pressable>
    </View>
  );
}

function StyleSheetFill() {
  return { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };
}

const useStyles = makeStyles(() => ({
  muteBtn: {
    position: "absolute",
    right: spacing.md,
    bottom: spacing.md,
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: "rgba(9,9,11,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
}));
