import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Plus } from "phosphor-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";

import { apiFetch, uploadFile } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { useToast } from "@/src/components/Toast";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

type StoryGroup = { user: { id: string; username: string; name: string; avatar_path: string | null }; items: any[]; is_me: boolean };

export function StoriesBar() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();

  const { data } = useQuery({ queryKey: ["stories"], queryFn: async () => apiFetch<{ stories: StoryGroup[] }>("/stories") });

  const addStory = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.7, videoMaxDuration: 30 });
    if (res.canceled || !res.assets[0]) return;
    const a = res.assets[0];
    const isVideo = a.type === "video";
    try {
      const path = await uploadFile(a.uri, isVideo ? "story.mp4" : "story.jpg", isVideo ? "video/mp4" : "image/jpeg");
      await apiFetch("/stories", { method: "POST", body: JSON.stringify({ media_path: path, media_type: isVideo ? "video" : "image" }) });
      toast.show("Story added — live for 24 hours ⏳", "success");
      queryClient.invalidateQueries({ queryKey: ["stories"] });
    } catch (e: any) {
      toast.show(e?.message ?? "Could not add story", "error");
    }
  };

  const groups = data?.stories ?? [];
  const mine = groups.find((g) => g.is_me);
  const others = groups.filter((g) => !g.is_me);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      <Pressable testID="add-story-button" onPress={mine ? () => router.push(`/stories/${mine.user.id}`) : addStory} style={styles.item}>
        <View style={styles.addWrap}>
          <Avatar path={mine?.user.avatar_path} name={mine?.user.name} size={62} />
          <Pressable onPress={addStory} style={styles.addBadge}><Plus size={14} weight="bold" color={colors.onBrandPrimary} /></Pressable>
        </View>
        <Text style={styles.label} numberOfLines={1}>Your story</Text>
      </Pressable>

      {others.map((g) => (
        <Pressable key={g.user.id} testID={`story-${g.user.id}`} onPress={() => router.push(`/stories/${g.user.id}`)} style={styles.item}>
          <LinearGradient colors={[colors.brandSecondary, colors.brandPrimary]} style={styles.ring}>
            <View style={styles.ringInner}>
              <Avatar path={g.user.avatar_path} name={g.user.name} size={58} />
            </View>
          </LinearGradient>
          <Text style={styles.label} numberOfLines={1}>{g.user.username}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingVertical: spacing.md },
  item: { alignItems: "center", width: 72 },
  addWrap: { width: 66, height: 66, alignItems: "center", justifyContent: "center" },
  addBadge: { position: "absolute", right: 0, bottom: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface },
  ring: { width: 66, height: 66, borderRadius: 33, alignItems: "center", justifyContent: "center" },
  ringInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  label: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: spacing.xs },
}));
