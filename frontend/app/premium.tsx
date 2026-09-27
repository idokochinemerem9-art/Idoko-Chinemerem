import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { CheckCircle, Copy, Crown, Timer, X } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { GlassView } from "@/src/components/GlassView";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { payForPremium } from "@/src/payments";
import { useAuth } from "@/src/auth";
import { currency, formatCountdown } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type PremiumStatus = {
  is_premium: boolean; premium_until: string | null; window_hours: number;
  window: { active: boolean; remaining_seconds: number; started_today: boolean };
  pending?: boolean;
  price: number; currency: string; symbol: string;
  payment_details: Record<string, string>;
  limits: { free: any; premium: any };
};

const ART = "https://images.unsplash.com/photo-1690321607902-2799a1e8eaaa?crop=entropy&cs=srgb&fm=jpg&q=85&w=800";
const PERKS = ["10-hour daily activity window", "Expanded posting, likes & comments", "Find Partner ❤️ matching", "Priority in discovery", "Keep earning rewards faster"];

export default function Premium() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();

  const { data, isLoading, refetch } = useQuery({ queryKey: ["premium"], queryFn: async () => apiFetch<PremiumStatus>("/premium/status") });
  const { data: payCfg } = useQuery({ queryKey: ["paymentsConfig"], queryFn: async () => apiFetch<{ enabled: boolean }>("/payments/config") });
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);

  const razorpayPay = async () => {
    setBusy(true);
    try {
      await payForPremium();
      toast.show("Payment verified — Premium is active! 👑", "success");
      refreshUser();
      queryClient.invalidateQueries({ queryKey: ["premium"] });
      refetch();
    } catch (e: any) {
      toast.show(e?.message ?? "Payment failed", "error");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (data?.window.active) setRemaining(data.window.remaining_seconds);
  }, [data]);

  useEffect(() => {
    if (!data?.window.active) return;
    const t = setInterval(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [data?.window.active]);

  const subscribe = async () => {
    setBusy(true);
    try {
      const method = data?.currency === "NGN" ? "OPay" : "UPI";
      await apiFetch("/premium/subscribe", { method: "POST", body: JSON.stringify({ method, reference: "manual" }) });
      toast.show("Payment submitted! We'll confirm and activate your Premium shortly. 👑", "success");
      refreshUser();
      queryClient.invalidateQueries({ queryKey: ["premium"] });
      refetch();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const startWindow = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ window: { remaining_seconds: number } }>("/premium/start-window", { method: "POST" });
      setRemaining(res.window.remaining_seconds);
      toast.show("Your 10-hour window has started!", "success");
      queryClient.invalidateQueries({ queryKey: ["premium"] });
      refetch();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    toast.show("Copied to clipboard", "success");
  };

  return (
    <View style={styles.root}>
      <Image source={{ uri: ART }} style={styles.bg} contentFit="cover" />
      <LinearGradient colors={["rgba(9,9,11,0.55)", "rgba(9,9,11,0.98)"]} style={styles.bgScrim} />

      <Pressable testID="close-premium" onPress={() => router.back()} style={[styles.close, { top: insets.top + 8 }]}>
        <X size={22} color={colors.onSurface} />
      </Pressable>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing["3xl"], paddingHorizontal: spacing.lg, paddingBottom: insets.bottom + spacing["3xl"] }} showsVerticalScrollIndicator={false}>
          <View style={styles.crownWrap}><Crown size={40} weight="fill" color={colors.brandSecondary} /></View>
          <Text style={styles.title}>Hello Premium</Text>

          {data?.is_premium ? (
            <>
              <GlassView intensity={40} style={styles.timerCard} testID="premium-timer-card">
                <View style={styles.timerHead}><Timer size={18} color={colors.brandSecondary} /><Text style={styles.timerLabel}>Premium Time Remaining</Text></View>
                {data.window.active ? (
                  <Text style={styles.timer} testID="premium-countdown">{formatCountdown(remaining)}</Text>
                ) : (
                  <Text style={styles.timerIdle}>{data.window.started_today ? "Window used for today" : "Ready to start"}</Text>
                )}
                {!data.window.active ? (
                  <PrimaryButton
                    testID="start-window-button"
                    label={data.window.started_today ? "Come back tomorrow" : "Start 10-Hour Window"}
                    onPress={startWindow}
                    loading={busy}
                    disabled={data.window.started_today}
                    style={{ marginTop: spacing.lg }}
                  />
                ) : (
                  <Text style={styles.activeNote}>Enjoy expanded access — post, like & comment freely.</Text>
                )}
              </GlassView>
              <Text style={styles.subActive}>Subscription active. Renews / expires based on your monthly plan.</Text>
            </>
          ) : (
            <>
              <Text style={styles.price}>{currency(data?.price ?? 0, data?.currency ?? "INR", data?.symbol)}<Text style={styles.perMonth}> / month</Text></Text>

              <View style={styles.perks}>
                {PERKS.map((p) => (
                  <View key={p} style={styles.perkRow}><CheckCircle size={18} weight="fill" color={colors.success} /><Text style={styles.perkText}>{p}</Text></View>
                ))}
              </View>

              <GlassView intensity={30} style={styles.payCard} testID="payment-details-card">
                <Text style={styles.payTitle}>Pay via {data?.payment_details.method}</Text>
                {data?.payment_details.upi_id ? (
                  <Pressable style={styles.payRow} onPress={() => copy(data.payment_details.upi_id)}>
                    <View><Text style={styles.payKey}>UPI ID</Text><Text style={styles.payVal}>{data.payment_details.upi_id}</Text></View>
                    <Copy size={18} color={colors.brandSecondary} />
                  </Pressable>
                ) : null}
                {data?.payment_details.account_number ? (
                  <>
                    <Pressable style={styles.payRow} onPress={() => copy(data.payment_details.account_number)}>
                      <View><Text style={styles.payKey}>{data.payment_details.bank} Account</Text><Text style={styles.payVal}>{data.payment_details.account_number}</Text></View>
                      <Copy size={18} color={colors.brandSecondary} />
                    </Pressable>
                    <View style={styles.payRow}><View><Text style={styles.payKey}>Account Name</Text><Text style={styles.payVal}>{data.payment_details.account_name}</Text></View></View>
                  </>
                ) : null}
                <Text style={styles.payNote}>Send {currency(data?.price ?? 0, data?.currency ?? "INR", data?.symbol)}, then tap the button below.</Text>
              </GlassView>

              {data?.pending ? (
                <GlassView intensity={30} style={styles.pendingCard} testID="premium-pending-card">
                  <Timer size={20} color={colors.brandSecondary} />
                  <Text style={styles.pendingTitle}>Payment under review</Text>
                  <Text style={styles.pendingText}>We've received your request. Premium activates as soon as we confirm your payment.</Text>
                </GlassView>
              ) : payCfg?.enabled ? (
                <PrimaryButton testID="razorpay-pay-button" label={`Pay ${currency(data?.price ?? 0, data?.currency ?? "INR", data?.symbol)} with Razorpay`} onPress={razorpayPay} loading={busy} style={{ marginTop: spacing.lg }} />
              ) : (
                <>
                  <PrimaryButton testID="subscribe-button" label="I've Paid — Submit for Confirmation" onPress={subscribe} loading={busy} style={{ marginTop: spacing.lg }} />
                  <Text style={styles.disclaimer}>Your payment is confirmed by our team before Premium activates. This keeps things secure.</Text>
                </>
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  bg: { position: "absolute", top: 0, left: 0, right: 0, height: 360 },
  bgScrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  close: { position: "absolute", right: 12, zIndex: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(24,24,27,0.7)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  crownWrap: { alignSelf: "flex-start", width: 72, height: 72, borderRadius: radius.lg, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center" },
  title: { color: colors.onSurface, fontSize: 34, fontWeight: "800", marginTop: spacing.lg, letterSpacing: -0.5 },
  price: { color: colors.onSurface, fontSize: 32, fontWeight: "800", marginTop: spacing.sm },
  perMonth: { color: colors.muted, fontSize: 16, fontWeight: "500" },
  perks: { marginTop: spacing.xl, gap: spacing.md },
  perkRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  perkText: { color: colors.onSurfaceSecondary, fontSize: 15 },
  payCard: { marginTop: spacing.xl, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border },
  payTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700", marginBottom: spacing.md },
  payRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  payKey: { color: colors.muted, fontSize: 12 },
  payVal: { color: colors.onSurface, fontSize: 16, fontWeight: "700", marginTop: 2 },
  payNote: { color: colors.muted, fontSize: 13, marginTop: spacing.md },
  disclaimer: { color: colors.muted, fontSize: 11, textAlign: "center", marginTop: spacing.md },
  pendingCard: { marginTop: spacing.lg, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, alignItems: "center", gap: spacing.sm },
  pendingTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "800" },
  pendingText: { color: colors.muted, fontSize: 13, textAlign: "center" },
  timerCard: { marginTop: spacing.xl, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
  timerHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  timerLabel: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  timer: { color: colors.onSurface, fontSize: 52, fontWeight: "800", letterSpacing: 1, marginTop: spacing.md, fontVariant: ["tabular-nums"] },
  timerIdle: { color: colors.onSurface, fontSize: 22, fontWeight: "700", marginTop: spacing.md },
  activeNote: { color: colors.muted, fontSize: 13, textAlign: "center", marginTop: spacing.lg },
  subActive: { color: colors.muted, fontSize: 13, textAlign: "center", marginTop: spacing.lg },
}));
