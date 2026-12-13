import { LinearGradient } from "expo-linear-gradient";
import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ApiError } from "@/src/api";
import { useAuth } from "@/src/auth";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function Login() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { login } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    if (!email.trim() || !password) {
      toast.show("Enter your email and password", "error");
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
      router.replace("/(tabs)");
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : "Login failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={[colors.brandTertiary, colors.surface, colors.surface]} style={styles.bgGradient} />
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing["3xl"], paddingBottom: insets.bottom + spacing.xl }]}
        bottomOffset={24}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandRow}>
          <LinearGradient colors={[colors.brandSecondary, colors.brandPrimary]} style={styles.logo}>
            <Text style={styles.logoText}>H</Text>
          </LinearGradient>
        </View>
        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>Sign in to Olliqgram — create, connect & earn.</Text>

        <View style={styles.form}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            testID="login-email-input"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />
          <Text style={styles.label}>Password</Text>
          <TextInput
            testID="login-password-input"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={colors.muted}
            secureTextEntry
            style={styles.input}
          />
          <PrimaryButton testID="login-submit-button" label="Sign In" onPress={onSubmit} loading={loading} style={{ marginTop: spacing.md }} />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>New to Olliqgram? </Text>
          <Link href="/(auth)/register" asChild>
            <Text testID="go-to-register-link" style={styles.footerLink}>Create account</Text>
          </Link>
        </View>
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  bgGradient: { position: "absolute", top: 0, left: 0, right: 0, height: 340, opacity: 0.5 },
  content: { paddingHorizontal: spacing.xl, flexGrow: 1 },
  brandRow: { alignItems: "flex-start", marginBottom: spacing.xl },
  logo: { width: 60, height: 60, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  logoText: { color: colors.onBrandPrimary, fontSize: 32, fontWeight: "800" },
  title: { color: colors.onSurface, fontSize: 34, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 15, marginTop: spacing.xs, marginBottom: spacing["2xl"] },
  form: { gap: spacing.sm },
  label: { color: colors.onSurfaceTertiary, fontSize: 13, fontWeight: "600", marginTop: spacing.sm },
  input: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 15,
    color: colors.onSurface,
    fontSize: 16,
  },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: spacing["2xl"] },
  footerText: { color: colors.muted, fontSize: 14 },
  footerLink: { color: colors.brandSecondary, fontSize: 14, fontWeight: "700" },
}));
