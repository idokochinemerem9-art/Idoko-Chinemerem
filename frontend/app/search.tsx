import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CaretLeft, ClockCounterClockwise, MagnifyingGlass } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, mediaUrl } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { compact } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";
import type { Post } from "@/src/components/PostCard";

type UserResult = { id: string; username: string; name: string; avatar_path: string | null; followers_count: number };

export default function SearchScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const initialQ = useLocalSearchParams<{ q?: string }>().q;
  useEffect(() => {
    if (initialQ) {
      setText(initialQ);
      setQuery(initialQ.trim());
    }
  }, [initialQ]);

  const results = useQuery({
    queryKey: ["search", query],
    queryFn: async () => apiFetch<{ users: UserResult[]; posts: Post[] }>(`/search?q=${encodeURIComponent(query)}`),
    enabled: query.length > 0,
  });

  const history = useQuery({ queryKey: ["searchHistory"], queryFn: async () => apiFetch<{ history: { id: string; query: string }[] }>("/search/history") });

  const runSearch = (q: string) => {
    setText(q);
    setQuery(q.trim());
    queryClient.invalidateQueries({ queryKey: ["searchHistory"] });
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="back-button" onPress={() => router.back()} hitSlop={8}><CaretLeft size={24} weight="bold" color={colors.onSurface} /></Pressable>
        <View style={styles.searchBox}>
          <MagnifyingGlass size={18} color={colors.muted} />
          <TextInput
            testID="search-input"
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => runSearch(text)}
            placeholder="Search people & posts"
            placeholderTextColor={colors.muted}
            autoFocus
            returnKeyType="search"
            style={styles.searchInput}
          />
        </View>
      </View>

      {query.length === 0 ? (
        <View style={{ padding: spacing.lg }}>
          <View style={styles.histHead}><ClockCounterClockwise size={18} color={colors.muted} /><Text style={styles.histTitle}>Recent searches</Text></View>
          <View style={styles.histWrap}>
            {(history.data?.history ?? []).map((h) => (
              <Pressable key={h.id} testID={`history-${h.id}`} onPress={() => runSearch(h.query)} style={styles.histChip}>
                <Text style={styles.histChipText}>{h.query}</Text>
              </Pressable>
            ))}
            {history.data?.history.length === 0 ? <Text style={styles.empty}>No recent searches.</Text> : null}
          </View>
        </View>
      ) : (
        <FlatList
          data={results.data?.users ?? []}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
          ListHeaderComponent={<Text style={styles.sectionTitle}>People</Text>}
          renderItem={({ item }) => (
            <Pressable testID={`search-user-${item.id}`} onPress={() => router.push(`/user/${item.id}`)} style={styles.userRow}>
              <Avatar path={item.avatar_path} name={item.name} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={styles.userName}>{item.name}</Text>
                <Text style={styles.userMeta}>@{item.username} · {compact(item.followers_count)} followers</Text>
              </View>
            </Pressable>
          )}
          ListFooterComponent={
            <View>
              {(results.data?.posts.length ?? 0) > 0 ? <Text style={styles.sectionTitle}>Posts</Text> : null}
              <View style={styles.grid}>
                {(results.data?.posts ?? []).map((p) => (
                  <Pressable key={p.id} testID={`search-post-${p.id}`} onPress={() => router.push(`/post/${p.id}`)} style={styles.gridItem}>
                    <Image source={{ uri: mediaUrl(p.media_path) }} style={styles.gridImg} contentFit="cover" />
                  </Pressable>
                ))}
              </View>
              {results.data && results.data.users.length === 0 && results.data.posts.length === 0 ? <Text style={styles.empty}>No results found.</Text> : null}
            </View>
          }
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  searchBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  searchInput: { flex: 1, color: colors.onSurface, fontSize: 15 },
  histHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.md },
  histTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  histWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  histChip: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  histChipText: { color: colors.onSurfaceSecondary, fontSize: 13 },
  sectionTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700", marginTop: spacing.lg, marginBottom: spacing.md },
  userRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  userName: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  userMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 2 },
  gridItem: { width: "32.6%", aspectRatio: 1 },
  gridImg: { width: "100%", height: "100%", backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm },
  empty: { color: colors.muted, fontSize: 14, marginTop: spacing.lg },
}));
