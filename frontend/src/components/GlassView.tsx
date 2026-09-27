import { BlurView } from "expo-blur";
import { Platform, StyleProp, View, ViewStyle } from "react-native";

import { useTheme } from "@/src/theme";

// Frosted glass surface. Blur + a translucent dark tint underneath so text
// stays readable (per design guidelines). On low-end/unsupported cases the
// tint alone still reads as a solid dark surface.
export function GlassView({
  children,
  intensity = 30,
  style,
  tint = "rgba(24,24,27,0.72)",
  testID,
}: {
  children?: React.ReactNode;
  intensity?: number;
  style?: StyleProp<ViewStyle>;
  tint?: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  if (Platform.OS === "web") {
    return (
      <View testID={testID} style={[{ backgroundColor: tint, borderColor: colors.border }, style]}>
        {children}
      </View>
    );
  }
  return (
    <BlurView intensity={intensity} tint="dark" testID={testID} style={[{ overflow: "hidden" }, style]}>
      <View style={[{ backgroundColor: tint, flex: 1 }, style]}>{children}</View>
    </BlurView>
  );
}
