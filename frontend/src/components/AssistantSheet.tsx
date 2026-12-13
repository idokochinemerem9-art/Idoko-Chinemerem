import { createAudioPlayer, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useRouter } from "expo-router";
import { Microphone, PaperPlaneTilt, Sparkle, Stop, X } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, mediaUrl, transcribeAudio } from "@/src/api";
import { useAssistant } from "@/src/assistant";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type Msg = { role: "user" | "assistant"; content: string };

let ttsPlayer: ReturnType<typeof createAudioPlayer> | null = null;
async function speak(url: string) {
  try {
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (ttsPlayer) { try { ttsPlayer.remove(); } catch { /* noop */ } ttsPlayer = null; }
    ttsPlayer = createAudioPlayer({ uri: url });
    ttsPlayer.play();
  } catch { /* playback best-effort */ }
}
function stopSpeak() {
  if (ttsPlayer) { try { ttsPlayer.pause(); ttsPlayer.remove(); } catch { /* noop */ } ttsPlayer = null; }
}

const GREETING: Msg = {
  role: "assistant",
  content: "Hey you 😏 I'm Olliq. Talk or type to me — ask me anything, or tell me where to go, like \"open my wallet\" or \"how do I earn rewards?\"",
};

export function AssistantSheet() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const { open, hide, voiceEnabled, voiceGender } = useAssistant();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [messages, setMessages] = useState<Msg[]>([GREETING]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const listRef = useRef<FlatList<Msg>>(null);

  useEffect(() => { if (!open) stopSpeak(); }, [open]);

  const scrollEnd = () => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);

  const send = async (text: string) => {
    const clean = text.trim();
    if (!clean || sending) return;
    stopSpeak();
    const history = messages.slice(-6);
    setMessages((m) => [...m, { role: "user", content: clean }]);
    setInput("");
    setSending(true);
    scrollEnd();
    try {
      const res = await apiFetch<{ reply: string; route: string | null; action: { type: string; user_id?: string; query?: string } | null }>("/assistant/chat", {
        method: "POST",
        body: JSON.stringify({ message: clean, history }),
      });
      setMessages((m) => [...m, { role: "assistant", content: res.reply }]);
      scrollEnd();
      if (voiceEnabled) {
        try {
          const tts = await apiFetch<{ media_path: string }>("/assistant/tts", {
            method: "POST",
            body: JSON.stringify({ text: res.reply, voice: voiceGender }),
          });
          const url = mediaUrl(tts.media_path);
          if (url) speak(url);
        } catch { /* voice optional */ }
      }
      const navigate = () => {
        if (res.action?.type === "open_chat" && res.action.user_id) { hide(); router.push(`/messages/${res.action.user_id}` as any); }
        else if (res.action?.type === "search" && res.action.query) { hide(); router.push(`/search?q=${encodeURIComponent(res.action.query)}` as any); }
        else if (res.route) { hide(); router.push(res.route as any); }
      };
      if (res.route || res.action) {
        setTimeout(navigate, voiceEnabled ? 700 : 250);
      }
    } catch (e: any) {
      toast.show(e?.message ?? "Assistant error", "error");
    } finally {
      setSending(false);
    }
  };

  const startRec = async () => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      if (!perm.canAskAgain) { toast.show("Enable microphone in Settings", "error"); Linking.openSettings(); }
      else toast.show("Microphone permission needed", "error");
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    } catch {
      toast.show("Could not start recording", "error");
    }
  };

  const stopRec = async () => {
    setRecording(false);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) return;
      setSending(true);
      const text = await transcribeAudio(uri);
      setSending(false);
      if (text) await send(text);
      else toast.show("Didn't catch that — try again", "info");
    } catch {
      setSending(false);
      toast.show("Could not process audio", "error");
    }
  };

  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={hide}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={hide} />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={0}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
            <View style={styles.grabber} />
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View style={styles.avatarDot}><Sparkle size={18} weight="fill" color={colors.onBrandPrimary} /></View>
                <View>
                  <Text style={styles.title}>Olliq</Text>
                  <Text style={styles.subtitle}>{voiceEnabled ? `Voice on · ${voiceGender === "male" ? "Male" : "Female"}` : "Voice off"}</Text>
                </View>
              </View>
              <Pressable testID="assistant-close" onPress={hide} hitSlop={8}><X size={22} color={colors.onSurface} /></Pressable>
            </View>

            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(_, i) => String(i)}
              style={styles.list}
              contentContainerStyle={{ paddingVertical: spacing.md, gap: spacing.sm }}
              onContentSizeChange={scrollEnd}
              renderItem={({ item, index }) => (
                <View testID={`assistant-bubble-${item.role}-${index}`} style={[styles.bubble, item.role === "user" ? styles.userBubble : styles.aiBubble]}>
                  <Text style={item.role === "user" ? styles.userText : styles.aiText}>{item.content}</Text>
                </View>
              )}
            />

            {sending ? (
              <View style={styles.typing}><ActivityIndicator size="small" color={colors.brand} /><Text style={styles.typingText}>{recording ? "Listening…" : "Thinking…"}</Text></View>
            ) : null}

            <View style={styles.inputRow}>
              <Pressable
                testID="assistant-mic"
                onPress={recording ? stopRec : startRec}
                style={[styles.micBtn, recording && styles.micBtnActive]}
                hitSlop={8}
              >
                {recording ? <Stop size={22} weight="fill" color="#FFFFFF" /> : <Microphone size={22} weight="fill" color={colors.onSurface} />}
              </Pressable>
              <TextInput
                testID="assistant-input"
                value={input}
                onChangeText={setInput}
                placeholder="Ask me anything…"
                placeholderTextColor={colors.muted}
                style={styles.input}
                onSubmitEditing={() => send(input)}
                returnKeyType="send"
                editable={!recording}
              />
              <Pressable testID="assistant-send" onPress={() => send(input)} style={styles.sendBtn} disabled={sending || !input.trim()} hitSlop={8}>
                <PaperPlaneTilt size={20} weight="fill" color={colors.onBrandPrimary} />
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingHorizontal: spacing.lg, height: "80%", borderTopWidth: 1, borderColor: colors.border },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.divider, marginTop: spacing.sm, marginBottom: spacing.sm },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatarDot: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  title: { color: colors.onSurface, fontSize: 16, fontWeight: "800" },
  subtitle: { color: colors.muted, fontSize: 12 },
  list: { flex: 1 },
  bubble: { maxWidth: "82%", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.lg },
  userBubble: { alignSelf: "flex-end", backgroundColor: colors.brandPrimary, borderBottomRightRadius: radius.xs },
  aiBubble: { alignSelf: "flex-start", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: radius.xs },
  userText: { color: colors.onBrandPrimary, fontSize: 15, lineHeight: 21 },
  aiText: { color: colors.onSurface, fontSize: 15, lineHeight: 21 },
  typing: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs },
  typingText: { color: colors.muted, fontSize: 13 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider },
  micBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  micBtnActive: { backgroundColor: colors.error, borderColor: colors.error },
  input: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: Platform.OS === "ios" ? 12 : 8, color: colors.onSurface, fontSize: 15 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.brandPrimary },
}));
