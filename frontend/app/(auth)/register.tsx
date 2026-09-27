import { LinearGradient } from "expo-linear-gradient";
import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "@/src/api";
import { useAuth } from "@/src/auth";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

const COUNTRIES: { label: string; value: "India" | "Nigeria"; sym: string }[] = [
  { label: "🇮🇳 India (₹)", value: "India", sym: "₹" },
  { label: "🇳🇬 Nigeria (₦)", value: "Nigeria", sym: "₦" },
];

export default function Register() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { register } = useAuth();
  const toast = useToast();

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState<"India" | "Nigeria">("India");
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    if (!name.trim() || !username.trim() || !email.trim() || password.length < 6) {
      toast.show("Fill all fields (password 6+ chars)", "error");
      return;
    }
    setLoading(true);
    try {
      await register({ name: name.trim(), username: username.trim(), email: email.trim(), password, country });
      router.replace("/(tabs)");
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "Registration failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={[colors.brandTertiary, colors.surface, colors.surface]} style={styles.bgGradient} />
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}
        bottomOffset={24}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Create your account</Text>
        <Text style={styles.subtitle}>Join Hello and start earning as you post.</Text>

        <View style={styles.form}>
          <Text style={styles.label}>Full name</Text>
          <TextInput testID="register-name-input" value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={colors.muted} style={styles.input} />

          <Text style={styles.label}>Username</Text>
          <TextInput testID="register-username-input" value={username} onChangeText={setUsername} placeholder="username" placeholderTextColor={colors.muted} autoCapitalize="none" style={styles.input} />

          <Text style={styles.label}>Email</Text>
          <TextInput testID="register-email-input" value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={colors.muted} autoCapitalize="none" keyboardType="email-address" style={styles.input} />

          <Text style={styles.label}>Password</Text>
          <TextInput testID="register-password-input" value={password} onChangeText={setPassword} placeholder="At least 6 characters" placeholderTextColor={colors.muted} secureTextEntry style={styles.input} />

          <Text style={styles.label}>Country & currency</Text>
          <View style={styles.countryRow}>
            {COUNTRIES.map((c) => {
              const selected = country === c.value;
              return (
                <Pressable
                  key={c.value}
                  testID={`register-country-${c.value}`}
                  onPress={() => setCountry(c.value)}
                  style={[styles.countryChip, selected && styles.countryChipActive]}
                >
                  <Text style={[styles.countryText, selected && styles.countryTextActive]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <PrimaryButton testID="register-submit-button" label="Create account" onPress={onSubmit} loading={loading} style={{ marginTop: spacing.md }} />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <Link href="/(auth)/login" asChild>
            <Text testID="go-to-login-link" style={styles.footerLink}>Sign in</Text>
          </Link>
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  bgGradient: { position: "absolute", top: 0, left: 0, right: 0, height: 300, opacity: 0.5 },
  content: { paddingHorizontal: spacing.xl, flexGrow: 1 },
  title: { color: colors.onSurface, fontSize: 30, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 15, marginTop: spacing.xs, marginBottom: spacing.xl },
  form: { gap: spacing.xs },
  label: { color: colors.onSurfaceTertiary, fontSize: 13, fontWeight: "600", marginTop: spacing.sm },
  input: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    color: colors.onSurface,
    fontSize: 16,
  },
  countryRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  countryChip: { flex: 1, paddingVertical: 14, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary, alignItems: "center" },
  countryChipActive: { borderColor: colors.brand, backgroundColor: colors.brandTertiary },
  countryText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  countryTextActive: { color: colors.onBrandTertiary },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: spacing.xl },
  footerText: { color: colors.muted, fontSize: 14 },
  footerLink: { color: colors.brandSecondary, fontSize: 14, fontWeight: "700" },
}));
