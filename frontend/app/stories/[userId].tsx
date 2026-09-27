import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { X } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Dimensions, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, mediaUrl } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { FeedVideo } from "@/src/components/FeedVideo";
import { timeAgo } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type StoryItem = { id: string; media_path: string; media_type: string; created_at: string };
type StoryGroup = { user: { id: string; username: string; name: string; avatar_path: string | null }; items: StoryItem[]; is_me: boolean };

const { width } = Dimensions.get("window");
const DURATION = 5000;

export default function StoryViewer() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { data, isLoading } = useQuery({ queryKey: ["stories"], queryFn: async () => apiFetch<{ stories: StoryGroup[] }>("/stories") });
  const group = data?.stories.find((g) => g.user.id === String(userId));
  const items = group?.items ?? [];

  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const current = items[index];
  const isVideo = current?.media_type === "video";

  useEffect(() => {
    if (!current) return;
    setProgress(0);
    if (timer.current) clearInterval(timer.current);
    const dur = isVideo ? 10000 : DURATION;
    const step = 50;
    let elapsed = 0;
    timer.current = setInterval(() => {
      elapsed += step;
      setProgress(elapsed / dur);
      if (elapsed >= dur) {
        if (timer.current) clearInterval(timer.current);
        next();
      }
    }, step);
    return () => { if (timer.current) clearInterval(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, current?.id]);

  const next = () => {
    if (index + 1 < items.length) setIndex((i) => i + 1);
    else router.back();
  };
  const prev = () => {
    if (index > 0) setIndex((i) => i - 1);
  };

  if (isLoading) {
    return <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>;
  }
  if (!group || items.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.empty}>No active stories.</Text>
        <Pressable testID="close-story" onPress={() => router.back()} style={styles.closeInline}><Text style={styles.closeInlineText}>Close</Text></Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {isVideo ? (
        <FeedVideo uri={mediaUrl(current.media_path)} active style={styles.media} />
      ) : (
        <Image source={{ uri: mediaUrl(current.media_path) }} style={styles.media} contentFit="contain" transition={150} />
      )}
      <LinearGradient colors={["rgba(9,9,11,0.6)", "transparent"]} style={styles.topScrim} pointerEvents="none" />

      {/* progress bars */}
      <View style={[styles.bars, { top: insets.top + spacing.sm }]}>
        {items.map((it, i) => (
          <View key={it.id} style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }]} />
          </View>
        ))}
      </View>

      <View style={[styles.header, { top: insets.top + spacing.lg }]}>
        <Avatar path={group.user.avatar_path} name={group.user.name} size={34} />
        <Text style={styles.headerName}>{group.user.username}</Text>
        <Text style={styles.headerTime}>{timeAgo(current.created_at)}</Text>
        <View style={{ flex: 1 }} />
        <Pressable testID="close-story" onPress={() => router.back()} hitSlop={10}><X size={24} color="#FFFFFF" /></Pressable>
      </View>

      {/* tap zones */}
      <Pressable testID="story-prev" style={[styles.zone, { left: 0 }]} onPress={prev} />
      <Pressable testID="story-next" style={[styles.zone, { right: 0 }]} onPress={next} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: "#000000" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#000000", gap: spacing.md },
  empty: { color: "#FFFFFF", fontSize: 16 },
  closeInline: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill, backgroundColor: colors.surfaceSecondary },
  closeInlineText: { color: colors.onSurface, fontWeight: "700" },
  media: { flex: 1, width: "100%" },
  topScrim: { position: "absolute", top: 0, left: 0, right: 0, height: 140 },
  bars: { position: "absolute", left: spacing.sm, right: spacing.sm, flexDirection: "row", gap: 4 },
  barTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.3)", overflow: "hidden" },
  barFill: { height: 3, backgroundColor: "#FFFFFF" },
  header: { position: "absolute", left: spacing.lg, right: spacing.lg, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  headerName: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  headerTime: { color: "rgba(255,255,255,0.7)", fontSize: 12 },
  zone: { position: "absolute", top: 100, bottom: 0, width: width * 0.4 },
}));
