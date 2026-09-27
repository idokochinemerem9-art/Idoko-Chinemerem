import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import { House, SmileyXEyes, User, Wallet } from "phosphor-react-native";
import { Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { AssistantFab } from "@/src/components/AssistantFab";

const ICONS: Record<string, any> = {
  index: House,
  wallet: Wallet,
  roast: SmileyXEyes,
  profile: User,
};

function FloatingTabBar({ state, navigation }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.wrap, { bottom: insets.bottom + spacing.sm }]} pointerEvents="box-none">
      <BlurView intensity={Platform.OS === "web" ? 0 : 40} tint="dark" style={styles.bar}>
        {state.routes.map((route: any, index: number) => {
          const focused = state.index === index;
          const Icon = ICONS[route.name] ?? House;
          const onPress = () => {
            if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Pressable key={route.key} testID={`tab-${route.name}`} onPress={onPress} style={styles.item}>
              <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
                <Icon size={24} weight={focused ? "fill" : "regular"} color={focused ? colors.onBrandPrimary : colors.muted} />
              </View>
            </Pressable>
          );
        })}
      </BlurView>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <FloatingTabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="wallet" />
        <Tabs.Screen name="roast" />
        <Tabs.Screen name="profile" />
      </Tabs>
      <AssistantFab />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: Platform.OS === "web" ? "rgba(24,24,27,0.95)" : "rgba(24,24,27,0.5)",
  },
  item: { paddingHorizontal: spacing.xs },
  iconWrap: {
    width: 52,
    height: 44,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  iconWrapActive: { backgroundColor: colors.brandPrimary },
}));
