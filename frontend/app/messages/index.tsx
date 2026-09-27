import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { CaretLeft, ChatCircleDots } from "phosphor-react-native";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { timeAgo } from "@/src/format";
import { makeStyles, spacing, useTheme } from "@/src/theme";

type Conv = { id: string; other: { id: string; username: string; name: string; avatar_path: string | null }; last_message: string; updated_at: string };

export default function Messages() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { data, isLoading, refetch, isRefetching } = useQuery({ queryKey: ["conversations"], queryFn: async () => apiFetch<{ conversations: Conv[] }>("/conversations") });

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="back-button" onPress={() => router.back()} hitSlop={8}><CaretLeft size={24} weight="bold" color={colors.onSurface} /></Pressable>
        <Text style={styles.title}>Messages</Text>
        <View style={{ width: 24 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>
      ) : (
        <FlatList
          data={data?.conversations ?? []}
          keyExtractor={(c) => c.id}
          onRefresh={refetch}
          refreshing={isRefetching}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
          renderItem={({ item }) => (
            <Pressable testID={`conversation-${item.other.id}`} onPress={() => router.push(`/messages/${item.other.id}`)} style={styles.row}>
              <Avatar path={item.other.avatar_path} name={item.other.name} size={52} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{item.other.name}</Text>
                <Text style={styles.preview} numberOfLines={1}>{item.last_message}</Text>
              </View>
              <Text style={styles.time}>{timeAgo(item.updated_at)}</Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <ChatCircleDots size={48} color={colors.muted} />
              <Text style={styles.emptyText}>No conversations yet.</Text>
              <Text style={styles.emptySub}>Visit a profile and tap Message to start chatting.</Text>
            </View>
          }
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
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  preview: { color: colors.muted, fontSize: 13, marginTop: 2 },
  time: { color: colors.muted, fontSize: 12 },
  empty: { alignItems: "center", marginTop: spacing["3xl"], gap: spacing.sm },
  emptyText: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  emptySub: { color: colors.muted, fontSize: 13, textAlign: "center", paddingHorizontal: spacing.xl },
}));
