import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { X } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { useAuth } from "@/src/auth";
import { currency } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type WalletData = { balance: number; currency: string; symbol: string; withdraw_min: number; withdraw_max: number };

export default function Withdraw() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { refreshUser, user } = useAuth();

  const { data } = useQuery({ queryKey: ["wallet"], queryFn: async () => apiFetch<WalletData>("/wallet") });
  const isNGN = (data?.currency ?? user?.currency) === "NGN";

  const [amount, setAmount] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountDetails, setAccountDetails] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) return toast.show("Enter a valid amount", "error");
    if (!accountName.trim() || !accountDetails.trim()) return toast.show("Enter your payout account details", "error");
    setLoading(true);
    try {
      await apiFetch("/wallet/withdraw", { method: "POST", body: JSON.stringify({ amount: amt, account_name: accountName.trim(), account_details: accountDetails.trim() }) });
      toast.show("Withdrawal requested — pending review", "success");
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      refreshUser();
      router.back();
    } catch (e: any) {
      toast.show(e?.message ?? "Withdrawal failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View style={{ width: 24 }} />
        <Text style={styles.title}>Withdraw</Text>
        <Pressable testID="close-withdraw" onPress={() => router.back()} hitSlop={8}><X size={22} color={colors.onSurface} /></Pressable>
      </View>

      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} bottomOffset={20} showsVerticalScrollIndicator={false}>
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Available balance</Text>
          <Text style={styles.balanceVal} testID="withdraw-balance">{currency(data?.balance ?? 0, data?.currency ?? "INR", data?.symbol)}</Text>
        </View>

        <Text style={styles.label}>Amount</Text>
        <TextInput testID="withdraw-amount-input" value={amount} onChangeText={setAmount} placeholder={`${data?.symbol ?? ""}0`} placeholderTextColor={colors.muted} keyboardType="numeric" style={styles.input} />
        <Text style={styles.hint}>Min {currency(data?.withdraw_min ?? 0, data?.currency ?? "INR", data?.symbol)} · Max {currency(data?.withdraw_max ?? 0, data?.currency ?? "INR", data?.symbol)}</Text>

        <Text style={styles.label}>Account holder name</Text>
        <TextInput testID="withdraw-name-input" value={accountName} onChangeText={setAccountName} placeholder="Full name" placeholderTextColor={colors.muted} style={styles.input} />

        <Text style={styles.label}>{isNGN ? "Bank account number" : "UPI ID / Bank account"}</Text>
        <TextInput testID="withdraw-account-input" value={accountDetails} onChangeText={setAccountDetails} placeholder={isNGN ? "e.g. OPay 7015993544" : "e.g. name@upi"} placeholderTextColor={colors.muted} autoCapitalize="none" style={styles.input} />

        <PrimaryButton testID="submit-withdraw-button" label="Request Withdrawal" onPress={submit} loading={loading} style={{ marginTop: spacing.xl }} />
        <Text style={styles.note}>Withdrawals are reviewed manually and paid to your provided account.</Text>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  closeHit: { padding: 2 },
  balanceCard: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.xl, alignItems: "center" },
  balanceLabel: { color: colors.muted, fontSize: 13 },
  balanceVal: { color: colors.onSurface, fontSize: 36, fontWeight: "800", marginTop: spacing.xs },
  label: { color: colors.onSurfaceTertiary, fontSize: 13, fontWeight: "600", marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: 14, color: colors.onSurface, fontSize: 16 },
  hint: { color: colors.muted, fontSize: 12, marginTop: spacing.xs },
  note: { color: colors.muted, fontSize: 12, textAlign: "center", marginTop: spacing.md },
}));
