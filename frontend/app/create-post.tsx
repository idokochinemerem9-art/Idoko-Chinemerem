import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import Slider from "@react-native-community/slider";
import { useRouter } from "expo-router";
import { Camera, ImageSquare, MusicNotes, VideoCamera, X } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, uploadFile } from "@/src/api";
import { FILTERS, filterColor, CROPS, cropRatio } from "@/src/filters";
import { PrimaryButton } from "@/src/components/PrimaryButton";
import { useToast } from "@/src/components/Toast";
import { useAuth } from "@/src/auth";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

function fmt(s: number) {
  const sec = Math.max(0, Math.round(s));
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function CreatePost() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();

  const [uri, setUri] = useState<string | null>(null);
  const [kind, setKind] = useState<"image" | "video">("image");
  const [caption, setCaption] = useState("");
  const [loading, setLoading] = useState(false);
  const [music, setMusic] = useState<any>(null);
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicQuery, setMusicQuery] = useState("");
  const [musicResults, setMusicResults] = useState<any[]>([]);
  const [musicLoading, setMusicLoading] = useState(false);
  const [filter, setFilter] = useState<string>("none");
  const [overlayText, setOverlayText] = useState("");
  const [crop, setCrop] = useState<string>("portrait");
  const [duration, setDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);

  const searchMusic = async () => {
    if (!musicQuery.trim()) return;
    setMusicLoading(true);
    try {
      const res = await apiFetch<{ tracks: any[] }>(`/music/search?q=${encodeURIComponent(musicQuery.trim())}`);
      setMusicResults(res.tracks);
    } catch {
      toast.show("Music search failed", "error");
    } finally {
      setMusicLoading(false);
    }
  };

  const previewPlayer = useVideoPlayer(kind === "video" && uri ? uri : "", (p) => {
    p.loop = false;
    p.muted = true;
  });
  // Reset trim whenever a new clip is chosen.
  useEffect(() => { setDuration(0); setTrimStart(0); setTrimEnd(0); }, [uri]);
  useEffect(() => {
    if (kind !== "video" || !uri) return;
    try { previewPlayer.play(); } catch { /* released */ }
    const poll = setInterval(() => {
      try {
        const d = previewPlayer.duration;
        if (d && d > 0) {
          setDuration(d);
          setTrimEnd((e) => (e > 0 ? e : d));
          clearInterval(poll);
        }
      } catch { /* not ready */ }
    }, 300);
    return () => clearInterval(poll);
  }, [uri, kind, previewPlayer]);
  // Loop the preview within the kept (trimmed) range.
  useEffect(() => {
    if (kind !== "video" || !uri || duration <= 0) return;
    const t = setInterval(() => {
      try {
        const end = trimEnd > 0 ? trimEnd : duration;
        const cur = previewPlayer.currentTime;
        if (cur >= end - 0.1 || cur < trimStart - 0.1) previewPlayer.currentTime = trimStart;
      } catch { /* released */ }
    }, 250);
    return () => clearInterval(t);
  }, [kind, uri, duration, trimStart, trimEnd, previewPlayer]);

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.75, videoMaxDuration: 60, allowsEditing: true });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setUri(a.uri);
      setKind(a.type === "video" ? "video" : "image");
    }
  };

  const capture = async () => {
    if (Platform.OS === "web") {
      toast.show("Camera capture works on the mobile app", "info");
      return;
    }
    const current = await ImagePicker.getCameraPermissionsAsync();
    let status = current.status;
    if (status !== "granted") {
      if (!current.canAskAgain) {
        toast.show("Enable camera access in Settings", "error");
        Linking.openSettings();
        return;
      }
      status = (await ImagePicker.requestCameraPermissionsAsync()).status;
    }
    if (status !== "granted") {
      toast.show("Camera permission is needed", "error");
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ["images", "videos"], quality: 0.75, videoMaxDuration: 60, allowsEditing: true });
    if (!res.canceled && res.assets[0]) {
      const a = res.assets[0];
      setUri(a.uri);
      setKind(a.type === "video" ? "video" : "image");
    }
  };

  const submit = async () => {
    if (!uri) {
      toast.show("Pick a photo or video to post", "error");
      return;
    }
    setLoading(true);
    try {
      const isVideo = kind === "video";
      const path = await uploadFile(uri, isVideo ? "post.mp4" : "post.jpg", isVideo ? "video/mp4" : "image/jpeg");
      const trimmed = kind === "video" && duration > 0 && (trimStart > 0.05 || (trimEnd > 0 && trimEnd < duration - 0.05));
      const res = await apiFetch<{ reward: number }>("/posts", { method: "POST", body: JSON.stringify({ media_path: path, media_type: kind, caption, music: kind === "video" ? music ?? undefined : undefined, overlay_text: overlayText.trim() || undefined, filter: filter !== "none" ? filter : undefined, crop: kind === "video" ? crop : undefined, trim_start: trimmed ? trimStart : undefined, trim_end: trimmed ? (trimEnd || duration) : undefined }) });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      queryClient.invalidateQueries({ queryKey: ["profile"] });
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
        <Pressable onPress={pick} style={[styles.picker, kind === "video" && uri ? { aspectRatio: cropRatio(crop) } : null]} testID="post-image-picker">
          {uri ? (
            kind === "video" ? (
              <VideoView player={previewPlayer} style={styles.pickerImg} contentFit="cover" nativeControls={false} />
            ) : (
              <Image source={{ uri }} style={styles.pickerImg} contentFit="cover" />
            )
          ) : (
            <View style={styles.pickerEmpty}>
              <View style={styles.pickerIcons}>
                <ImageSquare size={40} color={colors.muted} />
                <VideoCamera size={40} color={colors.muted} />
              </View>
              <Text style={styles.pickerText}>Tap to choose a photo or video</Text>
            </View>
          )}
          {uri && filterColor(filter) ? <View pointerEvents="none" style={[styles.previewOverlay, { backgroundColor: filterColor(filter)! }]} /> : null}
          {uri && overlayText ? <View pointerEvents="none" style={styles.previewTextWrap}><Text style={styles.previewText}>{overlayText}</Text></View> : null}
          {uri && kind === "video" ? <View style={styles.videoTag}><Text style={styles.videoTagText}>VIDEO</Text></View> : null}
        </Pressable>

        <View style={styles.sourceRow}>
          <Pressable testID="pick-gallery-button" onPress={pick} style={styles.sourceBtn}>
            <ImageSquare size={20} color={colors.onSurface} />
            <Text style={styles.sourceText}>Gallery</Text>
          </Pressable>
          <Pressable testID="capture-camera-button" onPress={capture} style={styles.sourceBtn}>
            <Camera size={20} color={colors.onSurface} />
            <Text style={styles.sourceText}>Camera</Text>
          </Pressable>
        </View>

        {kind === "video" ? (
          music ? (
            <View style={styles.musicChip} testID="selected-music">
              <Image source={{ uri: music.artwork }} style={styles.musicArt} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <Text style={styles.musicTitle} numberOfLines={1}>{music.title}</Text>
                <Text style={styles.musicArtist} numberOfLines={1}>{music.artist}</Text>
              </View>
              <Pressable testID="remove-music" onPress={() => setMusic(null)} hitSlop={8}><X size={18} color={colors.muted} /></Pressable>
            </View>
          ) : (
            <Pressable testID="add-music-button" onPress={() => setMusicOpen(true)} style={styles.addMusic}>
              <MusicNotes size={20} weight="fill" color={colors.brandSecondary} />
              <Text style={styles.addMusicText}>Add music to your video</Text>
            </Pressable>
          )
        ) : null}

        {uri ? (
          <>
            {kind === "video" ? (
              <>
                {duration > 0 ? (
                  <>
                    <Text style={styles.label}>Trim — keep {fmt(trimStart)}–{fmt(trimEnd || duration)} ({fmt((trimEnd || duration) - trimStart)})</Text>
                    <Text style={styles.trimSub}>Start · {fmt(trimStart)}</Text>
                    <Slider
                      testID="trim-start-slider"
                      minimumValue={0}
                      maximumValue={duration}
                      value={trimStart}
                      onValueChange={(v) => setTrimStart(Math.min(v, (trimEnd || duration) - 0.5))}
                      minimumTrackTintColor={colors.brandPrimary}
                      maximumTrackTintColor={colors.border}
                      thumbTintColor={colors.brandPrimary}
                    />
                    <Text style={styles.trimSub}>End · {fmt(trimEnd || duration)}</Text>
                    <Slider
                      testID="trim-end-slider"
                      minimumValue={0}
                      maximumValue={duration}
                      value={trimEnd || duration}
                      onValueChange={(v) => setTrimEnd(Math.max(v, trimStart + 0.5))}
                      minimumTrackTintColor={colors.brandPrimary}
                      maximumTrackTintColor={colors.border}
                      thumbTintColor={colors.brandPrimary}
                    />
                  </>
                ) : null}
                <Text style={styles.label}>Crop</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
                  {CROPS.map((c) => (
                    <Pressable key={c.id} testID={`crop-${c.id}`} onPress={() => setCrop(c.id)} style={[styles.filterChip, crop === c.id && styles.filterChipActive]}>
                      <Text style={[styles.filterChipText, crop === c.id && styles.filterChipTextActive]}>{c.label}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            ) : null}
            <Text style={styles.label}>Effects & Filters</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
              {FILTERS.map((f) => (
                <Pressable key={f.id} testID={`filter-${f.id}`} onPress={() => setFilter(f.id)} style={[styles.filterChip, filter === f.id && styles.filterChipActive]}>
                  <View style={[styles.filterSwatch, f.color ? { backgroundColor: f.color } : styles.filterSwatchNone]} />
                  <Text style={[styles.filterChipText, filter === f.id && styles.filterChipTextActive]}>{f.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput testID="overlay-text-input" value={overlayText} onChangeText={setOverlayText} placeholder="Add text on your post (optional)" placeholderTextColor={colors.muted} style={styles.overlayInput} maxLength={120} />
          </>
        ) : null}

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
        <Text style={styles.hint}>Free users can post once per day and earn a reward for eligible posts. Videos up to 60s.</Text>

        <PrimaryButton testID="submit-post-button" label="Share Post" onPress={submit} loading={loading} style={{ marginTop: spacing.lg }} />
      </KeyboardAwareScrollView>

      {musicOpen ? (
        <View style={[styles.musicOverlay, { paddingTop: insets.top + spacing.sm }]} testID="music-overlay">
          <View style={styles.musicHeader}>
            <Text style={styles.musicHeaderTitle}>Add Music</Text>
            <Pressable testID="close-music" onPress={() => setMusicOpen(false)} hitSlop={8}><X size={24} color={colors.onSurface} /></Pressable>
          </View>
          <View style={styles.musicSearchBox}>
            <MusicNotes size={18} color={colors.muted} />
            <TextInput
              testID="music-search-input"
              value={musicQuery}
              onChangeText={setMusicQuery}
              onSubmitEditing={searchMusic}
              placeholder="Search songs & artists"
              placeholderTextColor={colors.muted}
              autoFocus
              returnKeyType="search"
              style={styles.musicSearchInput}
            />
            <Pressable testID="music-search-go" onPress={searchMusic}><Text style={styles.musicGo}>Search</Text></Pressable>
          </View>
          {musicLoading ? (
            <ActivityIndicator color={colors.brand} style={{ marginTop: spacing.xl }} />
          ) : (
            <FlatList
              data={musicResults}
              keyExtractor={(t) => t.id}
              contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <Pressable testID={`music-track-${item.id}`} onPress={() => { setMusic(item); setMusicOpen(false); }} style={styles.trackRow}>
                  <Image source={{ uri: item.artwork }} style={styles.trackArt} contentFit="cover" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.trackTitle} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.trackArtist} numberOfLines={1}>{item.artist}</Text>
                  </View>
                  <MusicNotes size={18} color={colors.brandSecondary} />
                </Pressable>
              )}
              ListEmptyComponent={musicQuery ? <Text style={styles.musicEmpty}>Search for a song to attach.</Text> : null}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  title: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  picker: { aspectRatio: 4 / 5, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  pickerImg: { width: "100%", height: "100%" },
  pickerEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md },
  pickerIcons: { flexDirection: "row", gap: spacing.lg },
  pickerText: { color: colors.muted, fontSize: 14 },
  videoTag: { position: "absolute", top: spacing.md, left: spacing.md, backgroundColor: "rgba(9,9,11,0.7)", paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.sm },
  previewOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  previewTextWrap: { position: "absolute", left: 0, right: 0, bottom: "12%", alignItems: "center", paddingHorizontal: spacing.lg },
  previewText: { color: "#FFFFFF", fontSize: 24, fontWeight: "900", textAlign: "center", textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  filterChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  filterChipActive: { borderColor: colors.brandPrimary, backgroundColor: colors.brandTertiary },
  filterChipText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "600" },
  filterChipTextActive: { color: colors.onSurface },
  filterSwatch: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.surfaceTertiary },
  filterSwatchNone: { borderWidth: 1, borderColor: colors.muted, backgroundColor: "transparent" },
  overlayInput: { marginTop: spacing.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, color: colors.onSurface, fontSize: 15 },
  trimSub: { color: colors.muted, fontSize: 12, marginTop: spacing.xs },
  videoTagText: { color: colors.onSurface, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  label: { color: colors.onSurfaceTertiary, fontSize: 13, fontWeight: "600", marginTop: spacing.lg, marginBottom: spacing.sm },
  sourceRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.md },
  sourceBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSecondary },
  sourceText: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  input: { backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.lg, color: colors.onSurface, fontSize: 16, minHeight: 90, textAlignVertical: "top" },
  hint: { color: colors.muted, fontSize: 12, marginTop: spacing.sm },
  addMusic: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed", backgroundColor: colors.surfaceSecondary },
  addMusicText: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  musicChip: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.md, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.brandTertiary },
  musicArt: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.surfaceTertiary },
  musicTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  musicArtist: { color: colors.muted, fontSize: 12, marginTop: 1 },
  musicOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  musicHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: spacing.md },
  musicHeaderTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "800" },
  musicSearchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: 10, marginBottom: spacing.md },
  musicSearchInput: { flex: 1, color: colors.onSurface, fontSize: 15 },
  musicGo: { color: colors.brandSecondary, fontSize: 14, fontWeight: "700" },
  trackRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  trackArt: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: colors.surfaceSecondary },
  trackTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  trackArtist: { color: colors.muted, fontSize: 12, marginTop: 1 },
  musicEmpty: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing.xl },
}));
