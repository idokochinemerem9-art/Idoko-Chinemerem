import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";

// Branded boot animation: bubbly "H" that pops + gently breathes on a ruby field.
export function HelloSplash() {
  const scale = useSharedValue(0.4);
  const opacity = useSharedValue(0);
  const ring = useSharedValue(0);

  useEffect(() => {
    opacity.value = withTiming(1, { duration: 400 });
    scale.value = withSequence(
      withTiming(1.12, { duration: 460, easing: Easing.out(Easing.back(1.6)) }),
      withRepeat(withSequence(withTiming(1.0, { duration: 900 }), withTiming(1.08, { duration: 900 })), -1, true),
    );
    ring.value = withDelay(300, withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.ease) }), -1, false));
  }, [opacity, scale, ring]);

  const hStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: (1 - ring.value) * 0.5, transform: [{ scale: 0.8 + ring.value * 0.9 }] }));

  return (
    <View style={styles.root}>
      <LinearGradient colors={["#F43F5E", "#E11D48", "#9F1239"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View style={[styles.ring, ringStyle]} />
      <Animated.View style={[styles.logo, hStyle]}>
        <Text style={styles.h}>H</Text>
      </Animated.View>
      <Text style={[styles.wordmark, { fontStyle: "italic" }]}>Olli<Text style={{ color: "#E11D48" }}>q</Text>gram</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#E11D48" },
  ring: { position: "absolute", width: 180, height: 180, borderRadius: 90, borderWidth: 3, borderColor: "rgba(255,255,255,0.8)" },
  logo: { width: 128, height: 128, borderRadius: 40, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
  h: { color: "#E11D48", fontSize: 78, fontWeight: "900", lineHeight: 84 },
  wordmark: { position: "absolute", bottom: 120, color: "#FFFFFF", fontSize: 26, fontWeight: "800", letterSpacing: 4, opacity: 0.95 },
});
