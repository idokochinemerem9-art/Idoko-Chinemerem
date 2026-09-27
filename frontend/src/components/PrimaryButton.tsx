import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { ActivityIndicator, Platform, Pressable, StyleProp, Text, View, ViewStyle } from "react-native";

import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Variant = "primary" | "secondary" | "ghost";

export function PrimaryButton({
  label,
  onPress,
  loading,
  disabled,
  variant = "primary",
  style,
  testID,
  icon,
}: {
  label: string;
  onPress?: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: Variant;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  icon?: React.ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  const handlePress = () => {
    if (isDisabled) return;
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onPress?.();
  };

  const content = (
    <View style={styles.row}>
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? colors.onBrandPrimary : colors.onSurface} />
      ) : (
        <>
          {icon}
          <Text style={[styles.label, variant === "secondary" && styles.labelSecondary, variant === "ghost" && styles.labelGhost]}>
            {label}
          </Text>
        </>
      )}
    </View>
  );

  if (variant === "primary") {
    return (
      <Pressable testID={testID} onPress={handlePress} disabled={isDisabled} style={({ pressed }) => [styles.base, style, isDisabled && styles.disabled, pressed && styles.pressed]}>
        <LinearGradient colors={[colors.brandSecondary, colors.brandPrimary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.gradient}>
          {content}
        </LinearGradient>
      </Pressable>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={handlePress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        variant === "secondary" ? styles.secondary : styles.ghost,
        styles.padded,
        style,
        isDisabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {content}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  base: { borderRadius: radius.pill, overflow: "hidden" },
  gradient: { paddingVertical: 15, paddingHorizontal: spacing.xl, alignItems: "center", justifyContent: "center" },
  padded: { paddingVertical: 15, paddingHorizontal: spacing.xl },
  secondary: { backgroundColor: colors.surfaceTertiary, borderWidth: 1, borderColor: colors.border },
  ghost: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  label: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "700" },
  labelSecondary: { color: colors.onSurface },
  labelGhost: { color: colors.onSurface },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
}));
