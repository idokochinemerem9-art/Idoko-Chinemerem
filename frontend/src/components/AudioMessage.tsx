import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Pause, Play } from "phosphor-react-native";
import { Pressable, Text, View } from "react-native";

import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

function fmt(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function AudioMessage({ uri, mine }: { uri: string; mine: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);

  const toggle = () => {
    if (status.playing) {
      player.pause();
    } else {
      if (status.didJustFinish || (status.duration && status.currentTime >= status.duration)) player.seekTo(0);
      player.play();
    }
  };

  const iconColor = mine ? colors.onBrandPrimary : colors.onSurface;
  const progress = status.duration ? Math.min(1, status.currentTime / status.duration) : 0;

  return (
    <Pressable testID="audio-message" onPress={toggle} style={styles.wrap}>
      {status.playing ? <Pause size={22} weight="fill" color={iconColor} /> : <Play size={22} weight="fill" color={iconColor} />}
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: iconColor }]} />
      </View>
      <Text style={[styles.time, { color: iconColor }]}>{fmt(status.playing || status.currentTime ? status.currentTime : status.duration)}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minWidth: 170 },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.25)", overflow: "hidden" },
  fill: { height: 4, borderRadius: 2 },
  time: { fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
}));
