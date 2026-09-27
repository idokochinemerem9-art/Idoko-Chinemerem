import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { Camera, X } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, uploadFile } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Avatar } from "@/src/components/Avatar";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

export default function EditProfile() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { user, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  const [name, setName] = useState(user?.name ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [location, setLocation] = useState(user?.location ?? "");
  const [website, setWebsite] = useState(user?.website ?? "");
  const [avatarPath, setAvatarPath] = useState(user?.avatar_path ?? null);
  const [saving, setSaving] = useState(false);

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
    if (res.canceled || !res.assets[0]) return;
    try {
      const path = await uploadFile(res.assets[0].uri, "avatar.jpg", "image/jpeg");
      setAvatarPath(path);
      toast.show("Photo ready — tap Save", "info");
    } catch (e: any) {
      toast.show(e?.message ?? "Upload failed", "error");
    }
  };

  const save = async () => {
    if (!name.trim()) {
      toast.show("Name can't be empty", "error");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim(), bio, location, website, avatar_path: avatarPath }),
      });
      await refreshUser();
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      toast.show("Profile updated", "success");
      router.back();
    } catch (e: any) {
      toast.show(e?.message ?? "Could not save", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="close-edit-profile" onPress={() => router.back()} hitSlop={8}><X size={24} color={colors.onSurface} /></Pressable>
        <Text style={styles.title}>Edit Profile</Text>
        <View style={{ width: 24 }} />
      </View>

      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} bottomOffset={20} showsVerticalScrollIndicator={false}>
        <View style={styles.avatarWrap}>
          <Pressable onPress={pickAvatar} testID="edit-avatar-button">
            <Avatar path={avatarPath} name={name} size={96} />
            <View style={styles.camBadge}><Camera size={16} weight="fill" color={colors.onBrandPrimary} /></View>
          </Pressable>
          <Text style={styles.changePhoto}>Change photo</Text>
        </View>

        <Text style={styles.label}>Name</Text>
        <TextInput testID="edit-name" value={name} onChangeText={setName} placeholder="Your name" placeholderTextColor={colors.muted} style={styles.input} maxLength={50} />

        <Text style={styles.label}>Bio</Text>
        <TextInput testID="edit-bio" value={bio} onChangeText={setBio} placeholder="Tell people about you" placeholderTextColor={colors.muted} style={[styles.input, styles.multiline]} multiline maxLength={160} />

        <Text style={styles.label}>Location</Text>
        <TextInput testID="edit-location" value={location} onChangeText={setLocation} placeholder="City, Country" placeholderTextColor={colors.muted} style={styles.input} maxLength={60} />

        <Text style={styles.label}>Website</Text>
        <TextInput testID="edit-website" value={website} onChangeText={setWebsite} placeholder="https://…" placeholderTextColor={colors.muted} autoCapitalize="none" keyboardType="url" style={styles.input} maxLength={100} />

        <PrimaryButton testID="save-profile-button" label="Save" onPress={save} loading={saving} style={{ marginTop: spacing.xl }} />
      </KeyboardAwareScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  avatarWrap: { alignItems: "center", marginBottom: spacing.lg },
  camBadge: { position: "absolute", right: -2, bottom: -2, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface },
  changePhoto: { color: colors.brandSecondary, fontSize: 13, fontWeight: "700", marginTop: spacing.sm },
  label: { color: colors.onSurfaceTertiary, fontSize: 13, fontWeight: "600", marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, color: colors.onSurface, fontSize: 16 },
  multiline: { minHeight: 84, textAlignVertical: "top" },
}));
