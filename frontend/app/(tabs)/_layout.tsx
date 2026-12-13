import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";
import { House, SmileyXEyes, User, Wallet } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import { LayoutAnimation, Platform, Pressable, UIManager, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, radius, spacing, useTheme } from "@/src/theme";
import { AssistantFab } from "@/src/components/AssistantFab";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const ICONS: Record<string, any> = {
  index: House,
  wallet: Wallet,
  roast: SmileyXEyes,
  profile: User,
};

const animate = () => {
  if (Platform.OS !== "web") LayoutAnimation.configureNext(LayoutAnimation.create(220, "easeInEaseOut", "opacity"));
};

function FloatingTabBar({ state, navigation }: any) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleCollapse = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { animate(); setExpanded(false); }, 3500);
  };
  const expand = () => { animate(); setExpanded(true); scheduleCollapse(); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const activeRoute = state.routes[state.index];
  const ActiveIcon = ICONS[activeRoute?.name] ?? House;

  if (!expanded) {
    return (
      <View style={[styles.wrap, { bottom: insets.bottom + spacing.sm }]} pointerEvents="box-none">
        <Pressable testID="tabbar-expand" onPress={expand}>
          <BlurView intensity={Platform.OS === "web" ? 0 : 40} tint="dark" style={[styles.bar, styles.collapsedBar]}>
            <View style={[styles.iconWrap, styles.iconWrapActive]}>
              <ActiveIcon size={24} weight="fill" color={colors.onBrandPrimary} />
            </View>
          </BlurView>
        </Pressable>
      </View>
    );
  }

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
            scheduleCollapse();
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
  collapsedBar: { paddingHorizontal: spacing.xs },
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
