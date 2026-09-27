import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Crown, Heart, MapPin, X } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError, apiFetch, mediaUrl } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { compact } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Suggestion = { id: string; username: string; name: string; bio: string; avatar_path: string | null; country: string; followers_count: number };

export default function Partner() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();

  const [index, setIndex] = useState(0);
  const [locked, setLocked] = useState(false);

  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ["partnerSuggestions"],
    queryFn: async () => apiFetch<{ suggestions: Suggestion[] }>("/partner/suggestions"),
    retry: false,
  });

  useEffect(() => {
    if (error instanceof ApiError && error.status === 403) setLocked(true);
  }, [error]);

  const suggestions = data?.suggestions ?? [];
  const current = suggestions[index];

  const decide = async (decision: "interested" | "skip") => {
    if (!current) return;
    try {
      const res = await apiFetch<{ matched: boolean }>(`/partner/decide?target_id=${current.id}&decision=${decision}`, { method: "POST" });
      if (res.matched) toast.show(`It's a match with ${current.name}! 💘`, "success");
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    }
    if (index + 1 >= suggestions.length) {
      setIndex(0);
      refetch();
    } else {
      setIndex((i) => i + 1);
    }
  };

  if (locked) {
    return (
      <View style={styles.root}>
        <CloseBtn onPress={() => router.back()} top={insets.top + 8} />
        <View style={styles.lockWrap}>
          <View style={styles.crownWrap}><Crown size={40} weight="fill" color={colors.brandSecondary} /></View>
          <Text style={styles.lockTitle}>Find Partner is Premium</Text>
          <Text style={styles.lockText}>Let Hello automatically find people for you to review and match with. Available on Premium.</Text>
          <PrimaryButton testID="partner-go-premium" label="Go Premium" onPress={() => router.replace("/premium")} style={{ marginTop: spacing.lg, alignSelf: "stretch" }} icon={<Crown size={18} weight="fill" color={colors.onBrandPrimary} />} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={styles.title}>Find Partner ❤️</Text>
        <CloseBtn onPress={() => router.back()} inline />
      </View>

      {isLoading || isRefetching ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>
      ) : !current ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>No more suggestions</Text>
          <Text style={styles.emptyText}>Check back later for new people.</Text>
          <PrimaryButton label="Refresh" variant="secondary" onPress={() => refetch()} style={{ marginTop: spacing.lg }} />
        </View>
      ) : (
        <View style={styles.cardArea}>
          <View style={styles.card} testID="partner-card">
            {current.avatar_path ? (
              <Image source={{ uri: mediaUrl(current.avatar_path) }} style={styles.cardImg} contentFit="cover" />
            ) : (
              <View style={styles.cardImgFallback}><Avatar name={current.name} size={120} /></View>
            )}
            <LinearGradient colors={["transparent", "rgba(9,9,11,0.95)"]} style={styles.cardScrim} />
            <View style={styles.cardInfo}>
              <Text style={styles.cardName}>{current.name}</Text>
              <View style={styles.cardMetaRow}>
                <MapPin size={14} color={colors.brandSecondary} />
                <Text style={styles.cardMeta}>{current.country} · {compact(current.followers_count)} followers</Text>
              </View>
              {current.bio ? <Text style={styles.cardBio} numberOfLines={2}>{current.bio}</Text> : null}
            </View>
          </View>

          <View style={styles.decisions}>
            <Pressable testID="partner-skip" onPress={() => decide("skip")} style={[styles.circle, styles.skipCircle]}>
              <X size={30} weight="bold" color={colors.error} />
            </Pressable>
            <Pressable testID="partner-interested" onPress={() => decide("interested")} style={[styles.circle, styles.likeCircle]}>
              <Heart size={32} weight="fill" color={colors.onBrandPrimary} />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

function CloseBtn({ onPress, top, inline }: { onPress: () => void; top?: number; inline?: boolean }) {
  const { colors } = useTheme();
  const base = { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(24,24,27,0.7)", alignItems: "center" as const, justifyContent: "center" as const, borderWidth: 1, borderColor: colors.border };
  if (inline) return <Pressable testID="close-partner" onPress={onPress} style={base}><X size={20} color={colors.onSurface} /></Pressable>;
  return <Pressable testID="close-partner" onPress={onPress} style={[base, { position: "absolute", right: 12, top, zIndex: 10 }]}><X size={20} color={colors.onSurface} /></Pressable>;
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  title: { color: colors.onSurface, fontSize: 22, fontWeight: "800" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.xs },
  emptyTitle: { color: colors.onSurface, fontSize: 20, fontWeight: "700" },
  emptyText: { color: colors.muted, fontSize: 14 },
  cardArea: { flex: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  card: { flex: 1, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.surfaceSecondary },
  cardImg: { width: "100%", height: "100%" },
  cardImgFallback: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceTertiary },
  cardScrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: 220 },
  cardInfo: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.xl },
  cardName: { color: colors.onSurface, fontSize: 28, fontWeight: "800" },
  cardMetaRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginTop: spacing.xs },
  cardMeta: { color: colors.onSurfaceSecondary, fontSize: 14 },
  cardBio: { color: colors.muted, fontSize: 14, marginTop: spacing.sm },
  decisions: { flexDirection: "row", justifyContent: "center", gap: spacing["2xl"], marginTop: spacing.xl },
  circle: { width: 68, height: 68, borderRadius: 34, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  skipCircle: { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
  likeCircle: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  lockWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
  crownWrap: { width: 80, height: 80, borderRadius: radius.lg, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  lockTitle: { color: colors.onSurface, fontSize: 24, fontWeight: "800", marginTop: spacing.lg },
  lockText: { color: colors.muted, fontSize: 15, textAlign: "center", marginTop: spacing.sm, lineHeight: 22 },
}));
