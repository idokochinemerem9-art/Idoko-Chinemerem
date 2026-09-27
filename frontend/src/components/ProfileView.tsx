import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { ChatCircle, Crown, Heart, PencilSimple, Play, SealCheck, SignOut, Trophy } from "phosphor-react-native";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, mediaUrl, uploadFile } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { useToast } from "@/src/components/Toast";
import { useAuth } from "@/src/auth";
import { compact, currency } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";
import type { Post } from "@/src/components/PostCard";

type ProfileData = {
  id: string; username: string; name: string; bio: string; avatar_path: string | null;
  currency: string; followers_count: number; following_count: number; posts_count: number;
  is_premium: boolean; wallet_balance: number; monetization_eligible: boolean;
  is_following: boolean; is_me: boolean; posts: Post[];
};

const GAP = 2;

export function ProfileView({ userId }: { userId: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { logout, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["profile", userId],
    queryFn: async () => apiFetch<ProfileData>(`/users/${userId}`),
  });

  const tabChrome = insets.bottom + 80;

  const onFollow = async () => {
    if (!data) return;
    try {
      await apiFetch(`/users/${userId}/follow`, { method: "POST" });
      refetch();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    }
  };

  const onEditAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
    if (res.canceled || !res.assets[0]) return;
    try {
      const path = await uploadFile(res.assets[0].uri, "avatar.jpg", "image/jpeg");
      await apiFetch("/auth/me", { method: "PATCH", body: JSON.stringify({ avatar_path: path }) });
      toast.show("Profile photo updated", "success");
      refreshUser();
      queryClient.invalidateQueries({ queryKey: ["profile", userId] });
      refetch();
    } catch (e: any) {
      toast.show(e?.message ?? "Upload failed", "error");
    }
  };

  const onLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  if (isLoading || !data) {
    return <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>;
  }

  const followersToGoal = Math.min(1, data.followers_count / 10000);

  const header = (
    <View>
      <LinearGradient colors={[colors.brandTertiary, colors.surface]} style={styles.cover} />
      <View style={styles.headerContent}>
        <Pressable onPress={data.is_me ? onEditAvatar : undefined} testID="profile-avatar">
          <Avatar path={data.avatar_path} name={data.name} size={88} />
          {data.is_me ? <View style={styles.editAvatarBadge}><PencilSimple size={13} weight="bold" color={colors.onBrandPrimary} /></View> : null}
        </Pressable>

        <View style={styles.nameRow}>
          <Text style={styles.name}>{data.name}</Text>
          {data.is_premium ? <SealCheck size={18} weight="fill" color={colors.brandSecondary} /> : null}
        </View>
        <Text style={styles.handle}>@{data.username}</Text>
        {data.bio ? <Text style={styles.bio}>{data.bio}</Text> : null}

        <View style={styles.stats}>
          <View style={styles.stat}><Text style={styles.statNum}>{compact(data.posts_count)}</Text><Text style={styles.statLabel}>Posts</Text></View>
          <View style={styles.statDivider} />
          <View style={styles.stat}><Text style={styles.statNum}>{compact(data.followers_count)}</Text><Text style={styles.statLabel}>Followers</Text></View>
          <View style={styles.statDivider} />
          <View style={styles.stat}><Text style={styles.statNum}>{compact(data.following_count)}</Text><Text style={styles.statLabel}>Following</Text></View>
        </View>

        {data.is_me ? (
          <>
            <View style={styles.actionRow}>
              <Pressable testID="profile-premium-button" onPress={() => router.push("/premium")} style={[styles.pillBtn, styles.pillPrimary]}>
                <Crown size={18} weight="fill" color={colors.onBrandPrimary} />
                <Text style={styles.pillPrimaryText}>{data.is_premium ? "Premium Active" : "Go Premium"}</Text>
              </Pressable>
              <Pressable testID="profile-partner-button" onPress={() => router.push("/partner")} style={[styles.pillBtn, styles.pillGhost]}>
                <Heart size={18} weight="fill" color={colors.brandSecondary} />
                <Text style={styles.pillGhostText}>Find Partner</Text>
              </Pressable>
            </View>

            <View style={styles.monetCard} testID="monetization-card">
              <View style={styles.monetRow}>
                <Trophy size={18} weight="fill" color={colors.warning} />
                <Text style={styles.monetTitle}>Creator Monetization</Text>
              </View>
              <Text style={styles.monetText}>
                {data.monetization_eligible ? "You're eligible! 10k followers reached 🎉" : `${compact(data.followers_count)} / 10K followers to unlock earning from your audience`}
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${followersToGoal * 100}%` }]} />
              </View>
              <Text style={styles.walletLine}>Wallet: {currency(data.wallet_balance, data.currency)}</Text>
            </View>

            <Pressable testID="profile-logout-button" onPress={onLogout} style={styles.logoutRow}>
              <SignOut size={18} color={colors.error} />
              <Text style={styles.logoutText}>Log out</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.actionRow}>
            <Pressable testID="profile-follow-button" onPress={onFollow} style={[styles.pillBtn, data.is_following ? styles.pillGhost : styles.pillPrimary]}>
              <Text style={data.is_following ? styles.pillGhostText : styles.pillPrimaryText}>{data.is_following ? "Following" : "Follow"}</Text>
            </Pressable>
            <Pressable testID="profile-message-button" onPress={() => router.push(`/messages/${data.id}`)} style={[styles.pillBtn, styles.pillGhost]}>
              <ChatCircle size={18} color={colors.onSurface} />
              <Text style={styles.pillGhostText}>Message</Text>
            </Pressable>
          </View>
        )}

        <Text style={styles.gridTitle}>Posts</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <FlatList
        data={data.posts}
        keyExtractor={(p) => p.id}
        numColumns={3}
        ListHeaderComponent={header}
        onRefresh={refetch}
        refreshing={isRefetching}
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: tabChrome, gap: GAP }}
        renderItem={({ item }) => (
          <Pressable style={styles.gridItem} onPress={() => router.push(`/post/${item.id}`)} testID={`grid-post-${item.id}`}>
            <Image source={{ uri: mediaUrl(item.media_path) }} style={styles.gridImg} contentFit="cover" transition={150} />
            {item.media_type === "video" ? (
              <View style={styles.playBadge}><Play size={14} weight="fill" color={colors.onSurface} /></View>
            ) : null}
          </Pressable>
        )}
        ListEmptyComponent={<Text style={styles.emptyGrid}>No posts yet.</Text>}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  cover: { height: 90, opacity: 0.6 },
  headerContent: { paddingHorizontal: spacing.lg, marginTop: -44, alignItems: "center" },
  editAvatarBadge: { position: "absolute", right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.md },
  name: { color: colors.onSurface, fontSize: 22, fontWeight: "800" },
  handle: { color: colors.muted, fontSize: 14, marginTop: 2 },
  bio: { color: colors.onSurfaceSecondary, fontSize: 14, textAlign: "center", marginTop: spacing.sm, paddingHorizontal: spacing.lg },
  stats: { flexDirection: "row", alignItems: "center", marginTop: spacing.lg, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.md, alignSelf: "stretch" },
  stat: { flex: 1, alignItems: "center" },
  statNum: { color: colors.onSurface, fontSize: 18, fontWeight: "800" },
  statLabel: { color: colors.muted, fontSize: 12, marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: colors.divider },
  actionRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.lg, alignSelf: "stretch" },
  pillBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingVertical: spacing.md, borderRadius: radius.pill },
  pillPrimary: { backgroundColor: colors.brandPrimary },
  pillPrimaryText: { color: colors.onBrandPrimary, fontSize: 14, fontWeight: "700" },
  pillGhost: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  pillGhostText: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  monetCard: { alignSelf: "stretch", marginTop: spacing.lg, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.lg },
  monetRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  monetTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  monetText: { color: colors.muted, fontSize: 13, marginTop: spacing.sm },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceTertiary, marginTop: spacing.md, overflow: "hidden" },
  progressFill: { height: 8, borderRadius: 4, backgroundColor: colors.brand },
  walletLine: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "600", marginTop: spacing.md },
  logoutRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.lg, paddingVertical: spacing.md },
  logoutText: { color: colors.error, fontSize: 14, fontWeight: "700" },
  gridTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700", alignSelf: "flex-start", marginTop: spacing.xl, marginBottom: spacing.sm },
  gridItem: { flex: 1, aspectRatio: 1 },
  gridImg: { width: "100%", height: "100%", backgroundColor: colors.surfaceSecondary },
  playBadge: { position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(9,9,11,0.55)", alignItems: "center", justifyContent: "center" },
  emptyGrid: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing.xl, width: "100%" },
}));
