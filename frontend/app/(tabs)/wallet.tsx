import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { ArrowDown, ArrowUp, Crown, Sparkle } from "phosphor-react-native";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { currency, timeAgo } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Txn = { id: string; kind: string; amount: number; description: string; status: string; created_at: string };
type WalletData = { balance: number; currency: string; symbol: string; withdraw_min: number; withdraw_max: number; transactions: Txn[] };

const WAVE_BG = "https://images.unsplash.com/photo-1710438399422-2fca27686bcd?crop=entropy&cs=srgb&fm=jpg&q=85&w=800";

export default function Wallet() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ["wallet"],
    queryFn: async () => apiFetch<WalletData>("/wallet"),
  });

  const tabChrome = insets.bottom + 80;

  const renderHeader = () => (
    <View>
      <View style={styles.hero}>
        <Image source={{ uri: WAVE_BG }} style={styles.heroBg} contentFit="cover" />
        <LinearGradient colors={["rgba(9,9,11,0.5)", "rgba(9,9,11,0.92)"]} style={styles.heroScrim} />
        <View style={styles.heroContent}>
          <Text style={styles.heroLabel}>Rewards Balance</Text>
          {isLoading ? (
            <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.md }} />
          ) : (
            <Text style={styles.balance} testID="wallet-balance">{currency(data?.balance ?? 0, data?.currency ?? "INR", data?.symbol)}</Text>
          )}
          <Text style={styles.heroSub}>Earn a little every time you like, comment & post.</Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Pressable testID="wallet-withdraw-button" onPress={() => router.push("/withdraw")} style={styles.actionCard}>
          <View style={styles.actionIcon}><ArrowUp size={20} weight="bold" color={colors.onSurface} /></View>
          <Text style={styles.actionText}>Withdraw</Text>
        </Pressable>
        <Pressable testID="wallet-premium-button" onPress={() => router.push("/premium")} style={styles.actionCard}>
          <View style={[styles.actionIcon, { backgroundColor: colors.brandTertiary }]}><Crown size={20} weight="fill" color={colors.brandSecondary} /></View>
          <Text style={styles.actionText}>Go Premium</Text>
        </Pressable>
      </View>

      <View style={styles.infoRow}>
        <Sparkle size={16} weight="fill" color={colors.brandSecondary} />
        <Text style={styles.infoText}>
          Min withdrawal {currency(data?.withdraw_min ?? 0, data?.currency ?? "INR", data?.symbol)} · Max {currency(data?.withdraw_max ?? 0, data?.currency ?? "INR", data?.symbol)}
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Activity</Text>
    </View>
  );

  return (
    <View style={styles.root}>
      <FlatList
        data={data?.transactions ?? []}
        keyExtractor={(t) => t.id}
        ListHeaderComponent={renderHeader}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + spacing.sm, paddingBottom: tabChrome, paddingHorizontal: spacing.lg }}
        onRefresh={refetch}
        refreshing={isRefetching}
        renderItem={({ item }) => {
          const credit = item.amount >= 0;
          return (
            <View style={styles.txn} testID={`txn-${item.id}`}>
              <View style={[styles.txnIcon, { backgroundColor: credit ? "rgba(5,150,105,0.15)" : "rgba(220,38,38,0.15)" }]}>
                {credit ? <ArrowDown size={18} weight="bold" color={colors.success} /> : <ArrowUp size={18} weight="bold" color={colors.error} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.txnDesc} numberOfLines={1}>{item.description}</Text>
                <Text style={styles.txnMeta}>{timeAgo(item.created_at)}{item.status !== "completed" ? ` · ${item.status}` : ""}</Text>
              </View>
              <Text style={[styles.txnAmount, { color: credit ? colors.success : colors.error }]}>
                {credit ? "+" : ""}{currency(item.amount, data?.currency ?? "INR", data?.symbol)}
              </Text>
            </View>
          );
        }}
        ListEmptyComponent={!isLoading ? <Text style={styles.empty}>No activity yet. Start engaging to earn!</Text> : null}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  hero: { height: 220, borderRadius: radius.lg, overflow: "hidden", justifyContent: "flex-end" },
  heroBg: { ...StyleSheetAbsolute() },
  heroScrim: { ...StyleSheetAbsolute() },
  heroContent: { padding: spacing.xl },
  heroLabel: { color: colors.onSurfaceSecondary, fontSize: 14, fontWeight: "600", opacity: 0.9 },
  balance: { color: colors.onSurface, fontSize: 48, fontWeight: "800", letterSpacing: -1, marginTop: spacing.xs },
  heroSub: { color: colors.muted, fontSize: 13, marginTop: spacing.sm },
  actionsRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.lg },
  actionCard: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.lg },
  actionIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceTertiary, alignItems: "center", justifyContent: "center" },
  actionText: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  infoRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.lg, paddingHorizontal: spacing.xs },
  infoText: { color: colors.muted, fontSize: 12, flexShrink: 1 },
  sectionTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "700", marginTop: spacing.xl, marginBottom: spacing.md },
  txn: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  txnIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  txnDesc: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  txnMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  txnAmount: { fontSize: 15, fontWeight: "700" },
  empty: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing.xl },
}));

function StyleSheetAbsolute() {
  return { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };
}
