import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CaretRight } from "phosphor-react-native";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { useToast } from "@/src/components/Toast";
import { compact } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Person = {
  id: string; username: string; name: string; avatar_path: string | null;
  followers_count: number; is_following: boolean; is_me: boolean;
};

export default function Connections() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ userId: string; type?: string }>();
  const userId = params.userId;
  const [tab, setTab] = useState<"followers" | "following">(params.type === "following" ? "following" : "followers");
  const [pending, setPending] = useState<Record<string, boolean>>({});

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["connections", userId, tab],
    queryFn: async () => apiFetch<{ users: Person[] }>(`/users/${userId}/${tab}`),
  });

  const toggleFollow = async (p: Person) => {
    setPending((s) => ({ ...s, [p.id]: true }));
    try {
      await apiFetch(`/users/${p.id}/follow`, { method: "POST" });
      refetch();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    } finally {
      setPending((s) => ({ ...s, [p.id]: false }));
    }
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="connections-back" onPress={() => router.back()} hitSlop={8}>
          <CaretRight size={24} color={colors.onSurface} style={{ transform: [{ rotate: "180deg" }] }} />
        </Pressable>
        <Text style={styles.title}>Connections</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.tabs}>
        <Pressable testID="tab-followers" onPress={() => setTab("followers")} style={[styles.tab, tab === "followers" && styles.tabActive]}>
          <Text style={[styles.tabText, tab === "followers" && styles.tabTextActive]}>Followers</Text>
        </Pressable>
        <Pressable testID="tab-following" onPress={() => setTab("following")} style={[styles.tab, tab === "following" && styles.tabActive]}>
          <Text style={[styles.tabText, tab === "following" && styles.tabTextActive]}>Following</Text>
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>
      ) : (
        <FlatList
          data={data?.users ?? []}
          keyExtractor={(p) => p.id}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
          renderItem={({ item }) => (
            <Pressable testID={`person-${item.id}`} style={styles.person} onPress={() => router.push(`/user/${item.id}`)}>
              <Avatar path={item.avatar_path} name={item.name} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={styles.personName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.personHandle} numberOfLines={1}>@{item.username} · {compact(item.followers_count)} followers</Text>
              </View>
              {item.is_me ? null : (
                <Pressable
                  testID={`follow-${item.id}`}
                  onPress={() => toggleFollow(item)}
                  disabled={pending[item.id]}
                  style={[styles.followBtn, item.is_following ? styles.followingBtn : styles.notFollowingBtn]}
                >
                  <Text style={[styles.followText, item.is_following ? styles.followingText : styles.notFollowingText]}>
                    {item.is_following ? "Following" : "Follow"}
                  </Text>
                </Pressable>
              )}
            </Pressable>
          )}
          ListEmptyComponent={<Text style={styles.empty}>{tab === "followers" ? "No followers yet." : "Not following anyone yet."}</Text>}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  tabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  tab: { flex: 1, alignItems: "center", paddingVertical: spacing.md, borderRadius: radius.pill, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  tabActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  tabText: { color: colors.onSurfaceSecondary, fontSize: 14, fontWeight: "700" },
  tabTextActive: { color: colors.onBrandPrimary },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  personName: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  personHandle: { color: colors.muted, fontSize: 13, marginTop: 1 },
  followBtn: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill },
  notFollowingBtn: { backgroundColor: colors.brandPrimary },
  followingBtn: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  followText: { fontSize: 13, fontWeight: "700" },
  notFollowingText: { color: colors.onBrandPrimary },
  followingText: { color: colors.onSurface },
  empty: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing.xl },
}));
