import { useInfiniteQuery } from "@tanstack/react-query";
import { BlurView } from "expo-blur";
import { useRouter } from "expo-router";
import { ChatCircleDots, MagnifyingGlass, Plus, Storefront } from "phosphor-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, Text, View, type ViewToken } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { PostCard, type Post } from "@/src/components/PostCard";
import { StoriesBar } from "@/src/components/StoriesBar";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

const PAGE = 8;
const CHIPS = ["For You", "Following", "Trending", "Fresh"] as const;

export default function Feed() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [chip, setChip] = useState<(typeof CHIPS)[number]>("For You");
  const scope = chip === "Following" ? "following" : "for_you";

  const query = useInfiniteQuery({
    queryKey: ["feed", scope],
    queryFn: async ({ pageParam = 0 }) => apiFetch<{ posts: Post[] }>(`/posts?skip=${pageParam}&limit=${PAGE}&scope=${scope}`),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => (lastPage.posts.length < PAGE ? undefined : allPages.length * PAGE),
  });

  const posts = useMemo(() => {
    const all = query.data?.pages.flatMap((p) => p.posts) ?? [];
    if (chip === "Trending") return [...all].sort((a, b) => b.likes_count - a.likes_count);
    if (chip === "Fresh") return [...all].sort((a, b) => (b.created_at > a.created_at ? 1 : -1));
    return all;
  }, [query.data, chip]);

  const tabChrome = insets.bottom + 80;

  const [activeId, setActiveId] = useState<string | null>(null);
  const viewedRef = useRef<Set<string>>(new Set());
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first?.item) setActiveId((first.item as Post).id);
    for (const v of viewableItems) {
      if (!v.isViewable || !v.item) continue;
      const id = (v.item as Post).id;
      if (viewedRef.current.has(id)) continue;
      viewedRef.current.add(id);
      apiFetch(`/posts/${id}/view`, { method: "POST" }).catch(() => {});
    }
  });
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 65 });
  const renderItem = useCallback(
    ({ item }: { item: Post }) => <PostCard post={item} active={item.id === activeId} />,
    [activeId],
  );

  return (
    <View style={styles.root}>
      {/* Sticky header */}
      <BlurView intensity={Platform.OS === "web" ? 0 : 50} tint="dark" style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={styles.headerRow}>
          <Text style={styles.logo}>Olli<Text style={styles.logoQ}>q</Text>gram</Text>
          <View style={styles.headerActions}>
            <Pressable testID="feed-marketplace-button" onPress={() => router.push("/marketplace")} hitSlop={8}>
              <Storefront size={24} color={colors.onSurface} />
            </Pressable>
            <Pressable testID="feed-search-button" onPress={() => router.push("/search")} hitSlop={8}>
              <MagnifyingGlass size={24} color={colors.onSurface} />
            </Pressable>
            <Pressable testID="feed-messages-button" onPress={() => router.push("/messages")} hitSlop={8}>
              <ChatCircleDots size={24} color={colors.onSurface} />
            </Pressable>
          </View>
        </View>
        <View style={styles.chipsRow}>
          {CHIPS.map((c) => {
            const active = chip === c;
            return (
              <Pressable key={c} testID={`feed-chip-${c}`} onPress={() => setChip(c)} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{c}</Text>
              </Pressable>
            );
          })}
        </View>
      </BlurView>

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        extraData={activeId}
        onViewableItemsChanged={onViewableItemsChanged.current}
        viewabilityConfig={viewabilityConfig.current}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 116, paddingBottom: tabChrome }}
        onEndReachedThreshold={0.5}
        onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && query.fetchNextPage()}
        ListHeaderComponent={<StoriesBar />}
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={query.refetch} tintColor={colors.brand} />}
        ListEmptyComponent={
          query.isLoading ? (
            <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>
          ) : (
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>{chip === "Following" ? "Nothing here yet" : "Your feed is empty"}</Text>
              <Text style={styles.emptyText}>{chip === "Following" ? "Follow people to see their latest posts here." : "Be the first to post and start earning rewards."}</Text>
              <Pressable testID="empty-create-post" onPress={() => router.push(chip === "Following" ? "/search" : "/create-post")} style={styles.emptyBtn}>
                <Text style={styles.emptyBtnText}>{chip === "Following" ? "Find people" : "Create a post"}</Text>
              </Pressable>
            </View>
          )
        }
        ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: spacing.xl }} color={colors.brand} /> : null}
      />

      <Pressable testID="create-post-fab" onPress={() => router.push("/create-post")} style={[styles.fab, { bottom: insets.bottom + 76 }]}>
        <Plus size={28} weight="bold" color={colors.onBrandPrimary} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    position: "absolute",
    top: 0, left: 0, right: 0,
    zIndex: 10,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: Platform.OS === "web" ? "rgba(9,9,11,0.92)" : "rgba(9,9,11,0.4)",
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  logo: { color: colors.onSurface, fontSize: 25, fontWeight: "800", fontStyle: "italic", letterSpacing: -0.3 },
  logoQ: { color: colors.brand, fontSize: 30, fontWeight: "900", fontStyle: "italic" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  chipsRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  chip: { height: 36, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  chipActive: { backgroundColor: colors.onSurface, borderColor: colors.onSurface },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.onSurfaceInverse },
  center: { alignItems: "center", justifyContent: "center", paddingTop: spacing["3xl"] * 2, paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyTitle: { color: colors.onSurface, fontSize: 20, fontWeight: "700" },
  emptyText: { color: colors.muted, fontSize: 14, textAlign: "center" },
  emptyBtn: { marginTop: spacing.md, backgroundColor: colors.brandPrimary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
  emptyBtnText: { color: colors.onBrandPrimary, fontWeight: "700" },
  fab: {
    position: "absolute",
    right: spacing.lg,
    width: 58, height: 58, borderRadius: 29,
    backgroundColor: colors.brandPrimary,
    alignItems: "center", justifyContent: "center",
    shadowColor: colors.brand, shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
}));
