import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowClockwise, Camera, ImageSquare, PaperPlaneTilt, SmileyXEyes } from "phosphor-react-native";
import { useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch } from "@/src/api";
import { GlassView } from "@/src/components/GlassView";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function Roast() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const [image, setImage] = useState<string | null>(null);
  const [base64, setBase64] = useState<string | null>(null);
  const [roast, setRoast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const tabChrome = insets.bottom + 80;

  const pickFromLibrary = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true, quality: 0.6, allowsEditing: true, aspect: [1, 1] });
    if (!res.canceled && res.assets[0]) handlePicked(res.assets[0]);
  };

  const openCamera = async () => {
    if (Platform.OS === "web") return pickFromLibrary();
    const current = await ImagePicker.getCameraPermissionsAsync();
    let status = current.status;
    if (status !== "granted") {
      if (!current.canAskAgain) {
        toast.show("Enable camera access in Settings to take a selfie", "error");
        Linking.openSettings();
        return;
      }
      const req = await ImagePicker.requestCameraPermissionsAsync();
      status = req.status;
    }
    if (status !== "granted") {
      toast.show("Camera permission is needed for selfies", "error");
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ cameraType: ImagePicker.CameraType.front, base64: true, quality: 0.6, allowsEditing: true, aspect: [1, 1] });
    if (!res.canceled && res.assets[0]) handlePicked(res.assets[0]);
  };

  const handlePicked = (asset: ImagePicker.ImagePickerAsset) => {
    setImage(asset.uri);
    setBase64(asset.base64 ?? null);
    setRoast(null);
  };

  const generate = async () => {
    if (!base64) {
      toast.show("Take or pick a selfie first", "error");
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ roast: string }>("/roast", { method: "POST", body: JSON.stringify({ image_base64: base64 }) });
      setRoast(res.roast);
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      toast.show(e?.message ?? "Could not generate roast", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={[colors.brandTertiary, colors.surface]} style={styles.bg} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + spacing.xl, paddingBottom: tabChrome, paddingHorizontal: spacing.lg }} showsVerticalScrollIndicator={false}>
        <View style={styles.titleRow}>
          <SmileyXEyes size={30} weight="fill" color={colors.brandSecondary} />
          <Text style={styles.title}>AI Camera Roast</Text>
        </View>
        <Text style={styles.subtitle}>Snap a selfie and let our AI playfully roast you. All in good fun 😄</Text>

        <View style={styles.preview}>
          {image ? (
            <Image source={{ uri: image }} style={styles.previewImg} contentFit="cover" />
          ) : (
            <View style={styles.previewEmpty}>
              <Camera size={54} color={colors.muted} />
              <Text style={styles.previewText}>No selfie yet</Text>
            </View>
          )}
        </View>

        <View style={styles.pickRow}>
          <PrimaryButton testID="roast-camera-button" label="Take Selfie" variant="secondary" onPress={openCamera} style={{ flex: 1 }} icon={<Camera size={18} color={colors.onSurface} />} />
          <PrimaryButton testID="roast-library-button" label="Gallery" variant="ghost" onPress={pickFromLibrary} style={{ flex: 1 }} icon={<ImageSquare size={18} color={colors.onSurface} />} />
        </View>

        {image ? (
          <PrimaryButton testID="roast-generate-button" label={roast ? "Roast Again" : "Roast Me!"} onPress={generate} loading={loading} style={{ marginTop: spacing.md }} icon={roast ? <ArrowClockwise size={18} color={colors.onBrandPrimary} /> : undefined} />
        ) : null}

        {loading ? (
          <View style={styles.loadingBox}><ActivityIndicator color={colors.brand} /><Text style={styles.loadingText}>Cooking up a roast…</Text></View>
        ) : null}

        {roast ? (
          <GlassView intensity={40} style={styles.roastCard} testID="roast-result">
            <Text style={styles.roastLabel}>🔥 Your Roast</Text>
            <Text style={styles.roastText}>{roast}</Text>
            <Pressable testID="roast-share-button" onPress={() => Share.share({ message: `My Hello AI roast: ${roast}` })} style={styles.shareRow}>
              <PaperPlaneTilt size={18} color={colors.brandSecondary} />
              <Text style={styles.shareText}>Share with friends</Text>
            </Pressable>
          </GlassView>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  bg: { position: "absolute", top: 0, left: 0, right: 0, height: 260, opacity: 0.4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { color: colors.onSurface, fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: spacing.xs, marginBottom: spacing.xl },
  preview: { aspectRatio: 1, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  previewImg: { width: "100%", height: "100%" },
  previewEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  previewText: { color: colors.muted, fontSize: 14 },
  pickRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.lg },
  loadingBox: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.xl },
  loadingText: { color: colors.muted, fontSize: 14 },
  roastCard: { marginTop: spacing.xl, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border },
  roastLabel: { color: colors.brandSecondary, fontSize: 13, fontWeight: "700", marginBottom: spacing.sm },
  roastText: { color: colors.onSurface, fontSize: 18, lineHeight: 26, fontWeight: "500" },
  shareRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.lg },
  shareText: { color: colors.brandSecondary, fontSize: 14, fontWeight: "700" },
}));
