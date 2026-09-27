import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { ImageSquare, Plus, Storefront, X } from "phosphor-react-native";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, mediaUrl, uploadFile } from "@/src/api";
import { useAuth } from "@/src/auth";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Ad = { id: string; title: string; description: string; media_path: string; link: string; advertiser: { username: string; name: string } | null };
type AdsData = { ads: Ad[]; ad_price: number; currency: string; symbol: string; is_premium: boolean };

export default function Marketplace() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const { data, isLoading } = useQuery({ queryKey: ["ads"], queryFn: async () => apiFetch<AdsData>("/ads") });

  const [creating, setCreating] = useState(false);
  const [uri, setUri] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [loading, setLoading] = useState(false);

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.75, allowsEditing: true });
    if (!res.canceled && res.assets[0]) setUri(res.assets[0].uri);
  };

  const openCreate = () => {
    if (!user?.is_premium) {
      toast.show("Go Premium to post ads — it's free once you're Premium", "info");
      router.push("/premium");
      return;
    }
    setCreating(true);
  };

  const submit = async () => {
    if (!uri || !title.trim()) return toast.show("Add an image and title", "error");
    setLoading(true);
    try {
      const path = await uploadFile(uri, "ad.jpg", "image/jpeg");
      await apiFetch("/ads", { method: "POST", body: JSON.stringify({ title: title.trim(), description: desc.trim(), media_path: path, link: "" }) });
      toast.show("Ad published! 🎉", "success");
      queryClient.invalidateQueries({ queryKey: ["ads"] });
      setCreating(false); setUri(null); setTitle(""); setDesc("");
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="close-marketplace" onPress={() => (creating ? setCreating(false) : router.back())} hitSlop={8}><X size={22} color={colors.onSurface} /></Pressable>
        <Text style={styles.title}>{creating ? "Post an Ad" : "Marketplace"}</Text>
        <View style={{ width: 22 }} />
      </View>

      {creating ? (
        <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }} bottomOffset={20} showsVerticalScrollIndicator={false}>
          <Pressable onPress={pick} style={styles.picker} testID="ad-image-picker">
            {uri ? <Image source={{ uri }} style={styles.pickerImg} contentFit="cover" /> : <View style={styles.pickerEmpty}><ImageSquare size={44} color={colors.muted} /><Text style={styles.pickerText}>Add product image</Text></View>}
          </Pressable>
          <Text style={styles.label}>Title</Text>
          <TextInput testID="ad-title-input" value={title} onChangeText={setTitle} placeholder="What are you promoting?" placeholderTextColor={colors.muted} style={styles.input} />
          <Text style={styles.label}>Description</Text>
          <TextInput testID="ad-desc-input" value={desc} onChangeText={setDesc} placeholder="Describe your product or service" placeholderTextColor={colors.muted} multiline style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]} />
          <Text style={styles.price}>✓ Free to post — included with your Premium plan</Text>
          <PrimaryButton testID="submit-ad-button" label="Publish Ad" onPress={submit} loading={loading} style={{ marginTop: spacing.md }} />
        </KeyboardAwareScrollView>
      ) : (
        <FlatList
          data={data?.ads ?? []}
          keyExtractor={(a) => a.id}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl }}
          ListHeaderComponent={
            <View style={styles.banner}>
              <Storefront size={22} weight="fill" color={colors.brandSecondary} />
              <Text style={styles.bannerText}>{user?.is_premium ? "Promote your products for free — included with Premium" : "Go Premium to promote your products on the Marketplace"}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.adCard} testID={`ad-${item.id}`}>
              <Image source={{ uri: mediaUrl(item.media_path) }} style={styles.adImg} contentFit="cover" />
              <LinearGradient colors={["transparent", "rgba(9,9,11,0.9)"]} style={styles.adScrim} />
              <View style={styles.adInfo}>
                <View style={styles.adTag}><Text style={styles.adTagText}>Sponsored</Text></View>
                <Text style={styles.adTitle}>{item.title}</Text>
                {item.description ? <Text style={styles.adDesc} numberOfLines={2}>{item.description}</Text> : null}
                <Text style={styles.adBy}>by {item.advertiser?.name ?? "Advertiser"}</Text>
              </View>
            </View>
          )}
          ListEmptyComponent={isLoading ? <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xl }} /> : <Text style={styles.empty}>No ads yet. Be the first to promote!</Text>}
        />
      )}

      {!creating ? (
        <Pressable testID="create-ad-fab" onPress={openCreate} style={[styles.fab, { bottom: insets.bottom + spacing.lg }]}>
          <Plus size={24} weight="bold" color={colors.onBrandPrimary} />
          <Text style={styles.fabText}>Post Ad</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  banner: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.brandTertiary, borderRadius: radius.md, padding: spacing.lg, marginBottom: spacing.lg },
  bannerText: { color: colors.onBrandTertiary, fontSize: 14, fontWeight: "600", flexShrink: 1 },
  adCard: { borderRadius: radius.lg, overflow: "hidden", marginBottom: spacing.lg, height: 220, backgroundColor: colors.surfaceSecondary },
  adImg: { width: "100%", height: "100%" },
  adScrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: 150 },
  adInfo: { position: "absolute", left: 0, right: 0, bottom: 0, padding: spacing.lg },
  adTag: { alignSelf: "flex-start", backgroundColor: colors.brandPrimary, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.sm, marginBottom: spacing.sm },
  adTagText: { color: colors.onBrandPrimary, fontSize: 11, fontWeight: "700" },
  adTitle: { color: colors.onSurface, fontSize: 20, fontWeight: "800" },
  adDesc: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: 2 },
  adBy: { color: colors.muted, fontSize: 12, marginTop: spacing.sm },
  empty: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing.xl },
  fab: { position: "absolute", right: spacing.lg, flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.brandPrimary, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.pill },
  fabText: { color: colors.onBrandPrimary, fontSize: 15, fontWeight: "700" },
  picker: { aspectRatio: 16 / 9, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  pickerImg: { width: "100%", height: "100%" },
  pickerEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm },
  pickerText: { color: colors.muted, fontSize: 14 },
  label: { color: colors.onSurfaceTertiary, fontSize: 13, fontWeight: "600", marginTop: spacing.lg, marginBottom: spacing.sm },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: 14, color: colors.onSurface, fontSize: 16 },
  price: { color: colors.muted, fontSize: 13, marginTop: spacing.md },
}));
