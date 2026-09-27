import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AudioModule, RecordingPresets, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CaretLeft, ImageSquare, Microphone, PaperPlaneRight, Phone, Stop, Translate, VideoCamera } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Platform, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, mediaUrl, uploadFile } from "@/src/api";
import { AudioMessage } from "@/src/components/AudioMessage";
import { Avatar } from "@/src/components/Avatar";
import { useToast } from "@/src/components/Toast";
import { useAuth } from "@/src/auth";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Message = { id: string; text: string; media_path: string | null; media_type: string | null; sender_id: string; created_at: string; reactions: Record<string, number>; my_reaction: string | null };
type Other = { id: string; username: string; name: string; avatar_path: string | null } | null;
type MessagesResponse = { messages: Message[]; other: Other; other_online: boolean; other_typing: boolean; other_last_seen: string | null };

const EMOJIS = ["❤️", "😂", "👍", "🔥", "😮", "😢"];

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const otherId = String(id);

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [reactingId, setReactingId] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);

  const { data, isLoading } = useQuery({
    queryKey: ["messages", otherId],
    queryFn: async () => apiFetch<MessagesResponse>(`/conversations/${otherId}/messages`),
    refetchInterval: 3000,
  });

  // Presence heartbeat while this screen is open.
  useEffect(() => {
    apiFetch("/presence/ping", { method: "POST" }).catch(() => {});
    const t = setInterval(() => apiFetch("/presence/ping", { method: "POST" }).catch(() => {}), 20000);
    return () => clearInterval(t);
  }, []);

  const onChangeText = (t: string) => {
    setText(t);
    if (typingTimer.current) return;
    apiFetch(`/conversations/${otherId}/typing`, { method: "POST" }).catch(() => {});
    typingTimer.current = setTimeout(() => { typingTimer.current = null; }, 3000);
  };

  const translateMsg = async (m: Message) => {
    if (translations[m.id]) {
      setTranslations((prev) => { const n = { ...prev }; delete n[m.id]; return n; });
      return;
    }
    try {
      const res = await apiFetch<{ translated: string }>("/translate", { method: "POST", body: JSON.stringify({ text: m.text, target: "English" }) });
      setTranslations((prev) => ({ ...prev, [m.id]: res.translated }));
    } catch (e: any) {
      toast.show(e?.message ?? "Translate failed", "error");
    }
  };

  const startCall = async (mode: "audio" | "video") => {
    try {
      const cfg = await apiFetch<{ enabled: boolean }>("/calls/config");
      if (!cfg.enabled) {
        toast.show("Calling is being set up — needs Agora keys + a device build", "info");
        return;
      }
      toast.show(`Starting ${mode} call…`, "info");
    } catch {
      toast.show("Calls unavailable", "error");
    }
  };

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["messages", otherId] });
    queryClient.invalidateQueries({ queryKey: ["conversations"] });
  };

  const sendText = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setText("");
    try {
      await apiFetch(`/conversations/${otherId}/messages`, { method: "POST", body: JSON.stringify({ text: t }) });
      invalidate();
    } catch (e: any) {
      toast.show(e?.message ?? "Could not send", "error");
      setText(t);
    } finally {
      setSending(false);
    }
  };

  const sendMedia = async (path: string, mediaType: string) => {
    try {
      await apiFetch(`/conversations/${otherId}/messages`, { method: "POST", body: JSON.stringify({ media_path: path, media_type: mediaType }) });
      invalidate();
    } catch (e: any) {
      toast.show(e?.message ?? "Could not send", "error");
    }
  };

  const attachPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.7 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const isVideo = a.type === "video";
    try {
      const path = await uploadFile(a.uri, isVideo ? "chat.mp4" : "chat.jpg", isVideo ? "video/mp4" : "image/jpeg");
      await sendMedia(path, isVideo ? "video" : "image");
    } catch (e: any) {
      toast.show(e?.message ?? "Upload failed", "error");
    }
  };

  const startRecording = async () => {
    if (Platform.OS === "web") {
      toast.show("Voice notes work on the mobile app", "info");
      return;
    }
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) {
        toast.show("Enable microphone in Settings for voice notes", "error");
        Linking.openSettings();
      } else {
        toast.show("Microphone permission is needed for voice notes", "error");
      }
      return;
    }
    try {
      await AudioModule.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      toast.show("Could not start recording", "error");
    }
  };

  const stopRecordingAndSend = async () => {
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (uri) {
        const path = await uploadFile(uri, "voice.m4a", "audio/m4a");
        await sendMedia(path, "audio");
      }
    } catch (e: any) {
      toast.show(e?.message ?? "Could not send voice note", "error");
    }
  };

  const react = async (messageId: string, emoji: string) => {
    setReactingId(null);
    try {
      await apiFetch(`/messages/${messageId}/react`, { method: "POST", body: JSON.stringify({ emoji }) });
      invalidate();
    } catch (e: any) {
      toast.show(e?.message ?? "Failed", "error");
    }
  };

  const other = data?.other;

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="back-button" onPress={() => router.back()} hitSlop={8}><CaretLeft size={24} weight="bold" color={colors.onSurface} /></Pressable>
        <Pressable style={styles.headerUser} onPress={() => other && router.push(`/user/${other.id}`)}>
          <Avatar path={other?.avatar_path} name={other?.name} size={36} />
          <View>
            <Text style={styles.headerName}>{other?.name ?? "Chat"}</Text>
            <Text style={styles.headerStatus} testID="chat-presence">
              {data?.other_typing ? "typing…" : data?.other_online ? "online" : data?.other_last_seen ? "offline" : ""}
            </Text>
          </View>
        </Pressable>
        <View style={styles.callBtns}>
          <Pressable testID="voice-call-button" onPress={() => startCall("audio")} hitSlop={8}><Phone size={22} color={colors.onSurface} /></Pressable>
          <Pressable testID="video-call-button" onPress={() => startCall("video")} hitSlop={8}><VideoCamera size={22} color={colors.onSurface} /></Pressable>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>
      ) : (
        <FlatList
          data={data?.messages ?? []}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          renderItem={({ item }) => {
            const mine = item.sender_id === user?.id;
            const reactionEntries = Object.entries(item.reactions ?? {});
            return (
              <View testID={`message-${item.id}`}>
                <Pressable
                  onLongPress={() => setReactingId(reactingId === item.id ? null : item.id)}
                  delayLongPress={250}
                  style={[styles.bubbleRow, { justifyContent: mine ? "flex-end" : "flex-start" }]}
                >
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, item.media_type === "image" || item.media_type === "video" ? styles.mediaBubble : null]}>
                    {item.media_type === "image" ? (
                      <Image source={{ uri: mediaUrl(item.media_path) }} style={styles.mediaImg} contentFit="cover" />
                    ) : item.media_type === "video" ? (
                      <Image source={{ uri: mediaUrl(item.media_path) }} style={styles.mediaImg} contentFit="cover" />
                    ) : item.media_type === "audio" ? (
                      <AudioMessage uri={mediaUrl(item.media_path)!} mine={mine} />
                    ) : (
                      <Text style={[styles.bubbleText, mine && { color: colors.onBrandPrimary }]}>{item.text}</Text>
                    )}
                  </View>
                </Pressable>

                {reactionEntries.length > 0 ? (
                  <View style={[styles.reactionsRow, { justifyContent: mine ? "flex-end" : "flex-start" }]}>
                    {reactionEntries.map(([emoji, count]) => (
                      <View key={emoji} style={styles.reactionChip}><Text style={styles.reactionText}>{emoji} {count}</Text></View>
                    ))}
                  </View>
                ) : null}

                {!item.media_type && item.text ? (
                  <View style={[styles.translateRow, { justifyContent: mine ? "flex-end" : "flex-start" }]}>
                    <Pressable testID={`translate-${item.id}`} onPress={() => translateMsg(item)} style={styles.translateBtn} hitSlop={6}>
                      <Translate size={13} color={colors.muted} />
                      <Text style={styles.translateBtnText}>{translations[item.id] ? "Hide translation" : "Translate"}</Text>
                    </Pressable>
                  </View>
                ) : null}
                {translations[item.id] ? (
                  <View style={[styles.bubbleRow, { justifyContent: mine ? "flex-end" : "flex-start" }]}>
                    <View testID={`translated-${item.id}`} style={[styles.bubble, styles.translatedBubble]}>
                      <Text style={styles.translatedText}>{translations[item.id]}</Text>
                    </View>
                  </View>
                ) : null}

                {reactingId === item.id ? (
                  <View style={[styles.emojiBar, { justifyContent: mine ? "flex-end" : "flex-start" }]}>
                    {EMOJIS.map((e) => (
                      <Pressable key={e} testID={`react-${e}`} onPress={() => react(item.id, e)} style={styles.emojiBtn}>
                        <Text style={styles.emoji}>{e}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          }}
          ListEmptyComponent={<Text style={styles.empty}>Say hello 👋  ·  long-press a message to react</Text>}
        />
      )}

      <View style={[styles.inputBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        {recState.isRecording ? (
          <>
            <View style={styles.recDot} />
            <Text style={styles.recText}>Recording… {Math.floor((recState.durationMillis ?? 0) / 1000)}s</Text>
            <Pressable testID="stop-recording-button" onPress={stopRecordingAndSend} style={[styles.sendBtn, { backgroundColor: colors.error }]}>
              <Stop size={20} weight="fill" color={colors.onError} />
            </Pressable>
          </>
        ) : (
          <>
            <Pressable testID="attach-photo-button" onPress={attachPhoto} hitSlop={8} style={styles.iconBtn}><ImageSquare size={24} color={colors.muted} /></Pressable>
            <TextInput testID="message-input" value={text} onChangeText={onChangeText} placeholder="Message…" placeholderTextColor={colors.muted} style={styles.input} />
            {text.trim() ? (
              <Pressable testID="send-message-button" onPress={sendText} disabled={sending} style={[styles.sendBtn, sending && { opacity: 0.5 }]}>
                <PaperPlaneRight size={20} weight="fill" color={colors.onBrandPrimary} />
              </Pressable>
            ) : (
              <Pressable testID="record-voice-button" onPress={startRecording} style={styles.sendBtn}>
                <Microphone size={20} weight="fill" color={colors.onBrandPrimary} />
              </Pressable>
            )}
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  headerUser: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
  headerName: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  headerStatus: { color: colors.brandSecondary, fontSize: 12, fontWeight: "600" },
  callBtns: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  bubbleRow: { flexDirection: "row" },
  bubble: { maxWidth: "78%", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.lg },
  mediaBubble: { padding: 4, overflow: "hidden" },
  bubbleMine: { backgroundColor: colors.brandPrimary, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: colors.surfaceSecondary, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: colors.border },
  bubbleText: { color: colors.onSurface, fontSize: 15, lineHeight: 20 },
  mediaImg: { width: 200, height: 200, borderRadius: radius.md },
  reactionsRow: { flexDirection: "row", gap: spacing.xs, marginTop: -spacing.sm, paddingHorizontal: spacing.xs },
  reactionChip: { backgroundColor: colors.surfaceTertiary, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2, borderWidth: 1, borderColor: colors.border },
  reactionText: { fontSize: 12, color: colors.onSurface },
  translateRow: { flexDirection: "row", marginTop: 2, paddingHorizontal: spacing.xs },
  translateBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 2 },
  translateBtnText: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  translatedBubble: { backgroundColor: colors.surfaceTertiary, borderWidth: 1, borderColor: colors.border, marginTop: 4 },
  translatedText: { color: colors.onSurfaceSecondary, fontSize: 14, fontStyle: "italic", lineHeight: 20 },
  emojiBar: { flexDirection: "row", gap: spacing.xs, marginTop: spacing.xs, backgroundColor: colors.surfaceSecondary, alignSelf: "flex-start", borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderWidth: 1, borderColor: colors.border },
  emojiBtn: { padding: spacing.xs },
  emoji: { fontSize: 22 },
  empty: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing["2xl"] },
  inputBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider },
  iconBtn: { padding: spacing.xs },
  input: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: 12, color: colors.onSurface, fontSize: 15 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  recDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.error },
  recText: { flex: 1, color: colors.onSurface, fontSize: 14, fontWeight: "600" },
}));
