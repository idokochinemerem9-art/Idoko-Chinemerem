import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { ImageSquare, X } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, uploadFile } from "@/src/api";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { useAuth } from "@/src/auth";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function CreatePost() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();

  const [uri, setUri] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [loading, setLoading] = useState(false);

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.75, allowsEditing: true, aspect: [4, 5] });
    if (!res.canceled && res.assets[0]) setUri(res.assets[0].uri);
  };

  const submit = async () => {
    if (!uri) {
      toast.show("Pick a photo to post", "error");
      return;
    }
    setLoading(true);
    try {
      const path = await uploadFile(uri, "post.jpg", "image/jpeg");
      const res = await apiFetch<{ reward: number }>("/posts", { method: "POST", body: JSON.stringify({ media_path: path, media_type: "image", caption }) });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      refreshUser();
      toast.show(res.reward > 0 ? "Posted! Reward added to your wallet 🎉" : "Posted!", "success");
      router.back();
    } catch (e: any) {
      toast.show(e?.message ?? "Could not post", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="close-create-post" onPress={() => router.back()} hitSlop={8}><X size={24} color={colors.onSurface} /></Pressable>
        <Text style={styles.title}>New Post</Text>
        <View style={{ width: 24 }} />
      </View>

      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} bottomOffset={20} showsVerticalScrollIndicator={false}>
        <Pressable onPress={pick} style={styles.picker} testID="post-image-picker">
          {uri ? (
            <Image source={{ uri }} style={styles.pickerImg} contentFit="cover" />
          ) : (
            <View style={styles.pickerEmpty}>
              <ImageSquare size={48} color={colors.muted} />
              <Text style={styles.pickerText}>Tap to choose a photo</Text>
            </View>
          )}
        </Pressable>

        <Text style={styles.label}>Caption</Text>
        <TextInput
          testID="post-caption-input"
          value={caption}
          onChangeText={setCaption}
          placeholder="Say something…"
          placeholderTextColor={colors.muted}
          multiline
          style={styles.input}
        />
        <Text style={styles.hint}>Free users can post once per day and earn a reward for eligible posts.</Text>

        <PrimaryButton testID="submit-post-button" label="Share Post" onPress={submit} loading={loading} style={{ marginTop: spacing.lg }} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  picker: { aspectRatio: 4 / 5, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  pickerImg: { width: "100%", height: "100%" },
  pickerEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  pickerText: { color: colors.muted, fontSize: 14 },
  label: { color: colors.onSurfaceTertiary, fontSize: 13, fontWeight: "600", marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.lg, color: colors.onSurface, fontSize: 16, minHeight: 90, textAlignVertical: "top" },
  hint: { color: colors.muted, fontSize: 12, marginTop: spacing.sm },
}));
