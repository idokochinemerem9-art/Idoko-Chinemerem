import { LinearGradient } from "expo-linear-gradient";
import { Sparkle } from "phosphor-react-native";
import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAssistant } from "@/src/assistant";
import { makeStyles, spacing, useTheme } from "@/src/theme";

// Floating AI assistant launcher — sits above the tab bar on the left.
export function AssistantFab() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { show } = useAssistant();

  return (
    <Pressable testID="assistant-fab" onPress={show} style={[styles.fab, { bottom: insets.bottom + 96 }]}>
      <LinearGradient colors={[colors.brandPrimary, colors.brandSecondary]} style={styles.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <Sparkle size={24} weight="fill" color={colors.onBrandPrimary} />
      </LinearGradient>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  fab: {
    position: "absolute",
    left: spacing.lg,
    width: 52,
    height: 52,
    borderRadius: 26,
    shadowColor: colors.brandPrimary,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  grad: { flex: 1, borderRadius: 26, alignItems: "center", justifyContent: "center" },
}));
