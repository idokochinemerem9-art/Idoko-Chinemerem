import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { CaretRight, CheckCircle, Crown, XCircle } from "phosphor-react-native";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Avatar } from "@/src/components/Avatar";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Req = {
  id: string;
  user: { id: string; name: string; username: string; avatar_path: string | null } | null;
  amount: number; currency: string; symbol: string; method: string; reference: string; created_at: string;
};

export default function AdminPremium() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user } = useAuth();
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const isAdmin = !!user?.is_admin;
  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["adminPremium"],
    queryFn: async () => apiFetch<{ requests: Req[] }>("/admin/premium/requests"),
    enabled: isAdmin,
  });

  const act = async (id: string, action: "confirm" | "reject") => {
    setBusy((s) => ({ ...s, [id]: true }));
    try {
      await apiFetch(`/admin/premium/${id}/${action}`, { method: "POST" });
      toast.show(action === "confirm" ? "Premium activated 👑" : "Request rejected", action === "confirm" ? "success" : "info");
      refetch();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    } finally {
      setBusy((s) => ({ ...s, [id]: false }));
    }
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="admin-back" onPress={() => router.back()} hitSlop={8}>
          <CaretRight size={24} color={colors.onSurface} style={{ transform: [{ rotate: "180deg" }] }} />
        </Pressable>
        <Text style={styles.title}>Premium Requests</Text>
        <View style={{ width: 24 }} />
      </View>

      {!isAdmin ? (
        <View style={styles.center}><Text style={styles.empty}>Admin access required.</Text></View>
      ) : isLoading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.brand} /></View>
      ) : (
        <FlatList
          data={data?.requests ?? []}
          keyExtractor={(r) => r.id}
          refreshing={isRefetching}
          onRefresh={refetch}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
          renderItem={({ item }) => (
            <View style={styles.card} testID={`request-${item.id}`}>
              <View style={styles.row}>
                <Avatar path={item.user?.avatar_path ?? null} name={item.user?.name ?? "?"} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name} numberOfLines={1}>{item.user?.name ?? "Unknown"}</Text>
                  <Text style={styles.handle} numberOfLines={1}>@{item.user?.username ?? "user"}</Text>
                </View>
                <View style={styles.amountWrap}>
                  <Crown size={16} weight="fill" color={colors.warning} />
                  <Text style={styles.amount}>{item.symbol}{item.amount}</Text>
                </View>
              </View>
              <Text style={styles.meta}>Method: {item.method} · Ref: {item.reference}</Text>
              <View style={styles.actions}>
                <Pressable testID={`reject-${item.id}`} disabled={busy[item.id]} onPress={() => act(item.id, "reject")} style={[styles.btn, styles.rejectBtn]}>
                  <XCircle size={18} color={colors.error} />
                  <Text style={[styles.btnText, { color: colors.error }]}>Reject</Text>
                </Pressable>
                <Pressable testID={`confirm-${item.id}`} disabled={busy[item.id]} onPress={() => act(item.id, "confirm")} style={[styles.btn, styles.confirmBtn]}>
                  <CheckCircle size={18} weight="fill" color={colors.onBrandPrimary} />
                  <Text style={[styles.btnText, { color: colors.onBrandPrimary }]}>Confirm & Activate</Text>
                </Pressable>
              </View>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>No pending premium requests.</Text>}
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
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md, gap: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  handle: { color: colors.muted, fontSize: 13, marginTop: 1 },
  amountWrap: { flexDirection: "row", alignItems: "center", gap: 4 },
  amount: { color: colors.onSurface, fontSize: 16, fontWeight: "800" },
  meta: { color: colors.muted, fontSize: 12 },
  actions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  btn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: spacing.md, borderRadius: radius.md },
  rejectBtn: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceTertiary },
  confirmBtn: { backgroundColor: colors.brandPrimary },
  btnText: { fontSize: 14, fontWeight: "700" },
  empty: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing.xl },
}));
