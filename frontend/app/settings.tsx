import { useRouter } from "expo-router";
import {
  CaretRight,
  Crown,
  GithubLogo,
  Globe,
  Heart,
  Lock,
  Megaphone,
  PencilSimple,
  ShieldCheck,
  SignOut,
  Sparkle,
  SpeakerHigh,
  Trash,
  Wallet,
} from "phosphor-react-native";
import { useState } from "react";
import { Alert, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { useAssistant } from "@/src/assistant";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

const LANGS = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
  { code: "ar", label: "العربية" },
  { code: "pt", label: "Português" },
];

export default function Settings() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user, logout, refreshUser } = useAuth();
  const assistant = useAssistant();

  const [isPrivate, setIsPrivate] = useState(!!user?.is_private);
  const [lang, setLang] = useState(user?.language ?? "en");

  const patch = async (body: object) => {
    try {
      await apiFetch("/auth/me", { method: "PATCH", body: JSON.stringify(body) });
      await refreshUser();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    }
  };

  const togglePrivate = (v: boolean) => {
    setIsPrivate(v);
    patch({ is_private: v });
  };

  const chooseLang = (code: string) => {
    setLang(code);
    patch({ language: code });
    toast.show("Language preference saved", "success");
  };

  const onLogout = async () => {
    await logout();
    router.replace("/(auth)/login");
  };

  const onDeleteAccount = () => {
    const doDelete = async () => {
      try {
        await apiFetch("/auth/me", { method: "DELETE" });
        await logout();
        router.replace("/(auth)/login");
      } catch (e: any) {
        toast.show(e?.message ?? "Could not delete account", "error");
      }
    };
    if (Platform.OS === "web") {
      if (typeof window === "undefined" || window.confirm("Delete your account permanently? This removes all your data and cannot be undone.")) doDelete();
      return;
    }
    Alert.alert(
      "Delete account?",
      "This permanently removes your profile, posts, messages, wallet and all data. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: doDelete },
      ],
    );
  };

  const Row = ({ icon, label, onPress, tint }: { icon: React.ReactNode; label: string; onPress: () => void; tint?: string }) => (
    <Pressable style={styles.row} onPress={onPress} testID={`settings-${label.replace(/\s+/g, "-").toLowerCase()}`}>
      <View style={styles.rowLeft}>{icon}<Text style={[styles.rowLabel, tint ? { color: tint } : null]}>{label}</Text></View>
      <CaretRight size={18} color={colors.muted} />
    </Pressable>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="close-settings" onPress={() => router.back()} hitSlop={8}>
          <CaretRight size={24} color={colors.onSurface} style={{ transform: [{ rotate: "180deg" }] }} />
        </Pressable>
        <Text style={styles.title}>Settings</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} showsVerticalScrollIndicator={false}>
        <Text style={styles.section}>Account</Text>
        <View style={styles.card}>
          <Row icon={<PencilSimple size={20} color={colors.onSurface} />} label="Edit Profile" onPress={() => router.push("/edit-profile")} />
          <View style={styles.divider} />
          <Row icon={<Crown size={20} color={colors.warning} weight="fill" />} label={user?.is_premium ? "Premium Active" : "Go Premium"} onPress={() => router.push("/premium")} />
          <View style={styles.divider} />
          <Row icon={<Wallet size={20} color={colors.brandSecondary} />} label="Wallet & Earnings" onPress={() => router.push("/(tabs)/wallet")} />
          {user?.is_admin ? (
            <>
              <View style={styles.divider} />
              <Row icon={<ShieldCheck size={20} color={colors.brandSecondary} weight="fill" />} label="Premium Requests (Admin)" onPress={() => router.push("/admin")} tint={colors.brandSecondary} />
            </>
          ) : null}
        </View>

        <Text style={styles.section}>Privacy</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowLeft}><Lock size={20} color={colors.onSurface} /><Text style={styles.rowLabel}>Private account</Text></View>
            <Switch
              testID="private-toggle"
              value={isPrivate}
              onValueChange={togglePrivate}
              trackColor={{ false: colors.surfaceTertiary, true: colors.brandPrimary }}
              thumbColor={colors.onBrandPrimary}
            />
          </View>
        </View>

        <Text style={styles.section}>App language</Text>
        <View style={styles.card}>
          <View style={styles.langWrap}>
            {LANGS.map((l) => (
              <Pressable
                key={l.code}
                testID={`lang-${l.code}`}
                onPress={() => chooseLang(l.code)}
                style={[styles.langChip, lang === l.code && styles.langChipActive]}
              >
                <Globe size={14} color={lang === l.code ? colors.onBrandPrimary : colors.muted} />
                <Text style={[styles.langText, lang === l.code && styles.langTextActive]}>{l.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Text style={styles.section}>AI Assistant</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowLeft}><Sparkle size={20} color={colors.brandSecondary} weight="fill" /><Text style={styles.rowLabel}>Voice replies</Text></View>
            <Switch
              testID="assistant-voice-toggle"
              value={assistant.voiceEnabled}
              onValueChange={assistant.setVoiceEnabled}
              trackColor={{ false: colors.surfaceTertiary, true: colors.brandPrimary }}
              thumbColor={colors.onBrandPrimary}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.voiceRow}>
            <Text style={styles.rowLabel}>Assistant voice</Text>
            <View style={styles.langWrap}>
              {(["female", "male"] as const).map((g) => (
                <Pressable key={g} testID={`voice-${g}`} onPress={() => assistant.setVoiceGender(g)} style={[styles.langChip, assistant.voiceGender === g && styles.langChipActive]}>
                  <SpeakerHigh size={14} color={assistant.voiceGender === g ? colors.onBrandPrimary : colors.muted} />
                  <Text style={[styles.langText, assistant.voiceGender === g && styles.langTextActive]}>{g === "female" ? "Female" : "Male"}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <Text style={styles.section}>Discover</Text>
        <View style={styles.card}>
          <Row icon={<Heart size={20} color={colors.brandSecondary} weight="fill" />} label="Find Partner" onPress={() => router.push("/partner")} />
          <View style={styles.divider} />
          <Row icon={<Megaphone size={20} color={colors.onSurface} />} label="Marketplace / Advertise" onPress={() => router.push("/marketplace")} />
        </View>

        <Text style={styles.section}>About</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.rowLeft}><GithubLogo size={20} color={colors.muted} /><Text style={styles.rowLabel}>Hello</Text></View>
            <Text style={styles.version}>v1.0.0</Text>
          </View>
        </View>

        <Pressable testID="settings-logout" onPress={onLogout} style={styles.logoutBtn}>
          <SignOut size={20} color={colors.error} />
          <Text style={styles.logoutText}>Log out</Text>
        </Pressable>

        <Pressable testID="delete-account" onPress={onDeleteAccount} style={styles.deleteBtn}>
          <Trash size={16} color={colors.muted} />
          <Text style={styles.deleteText}>Delete account</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  section: { color: colors.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, marginTop: spacing.xl, marginBottom: spacing.sm },
  card: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 52 },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowLabel: { color: colors.onSurface, fontSize: 15, fontWeight: "600" },
  divider: { height: 1, backgroundColor: colors.divider, marginLeft: spacing.lg },
  version: { color: colors.muted, fontSize: 13 },
  langWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, padding: spacing.md },
  voiceRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  langChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceTertiary },
  langChipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  langText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "600" },
  langTextActive: { color: colors.onBrandPrimary },
  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  logoutText: { color: colors.error, fontSize: 15, fontWeight: "700" },
  deleteBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.lg, paddingVertical: spacing.md },
  deleteText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
}));
