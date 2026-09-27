import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { ChatCircle, DotsThree, Eye, Heart, MusicNotes, PaperPlaneTilt, SealCheck } from "phosphor-react-native";
import { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { apiFetch, mediaUrl } from "@/src/api";
import { filterColor, cropRatio } from "@/src/filters";
import { Avatar } from "@/src/components/Avatar";
import { FeedVideo } from "@/src/components/FeedVideo";
import { useToast } from "@/src/components/Toast";
import { shareContent } from "@/src/share";
import { compact, timeAgo } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";

export type Post = {
  id: string;
  media_path: string;
  media_type: string;
  caption: string;
  likes_count: number;
  comments_count: number;
  views_count?: number;
  created_at: string;
  liked_by_me: boolean;
  is_ad?: boolean;
  music?: { title: string; artist: string; artwork?: string; preview_url?: string } | null;
  overlay_text?: string | null;
  filter?: string | null;
  crop?: string | null;
  trim_start?: number | null;
  trim_end?: number | null;
  author: { id: string; username: string; name: string; avatar_path: string | null; is_premium: boolean } | null;
};

export function PostCard({ post, active = false }: { post: Post; active?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [liked, setLiked] = useState(post.liked_by_me);
  const [likes, setLikes] = useState(post.likes_count);
  const [busy, setBusy] = useState(false);

  const uri = mediaUrl(post.media_path);

  const onLike = async () => {
    if (busy || liked) return; // likes are permanent — no unliking
    setBusy(true);
    setLiked(true);
    setLikes((n) => n + 1);
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const res = await apiFetch<{ liked: boolean; likes_count: number; reward: number }>(`/posts/${post.id}/like`, { method: "POST" });
      setLiked(res.liked);
      setLikes(res.likes_count);
      if (res.reward > 0) toast.show(`+ reward earned for your like!`, "success");
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
    } catch (e: any) {
      setLiked(false);
      setLikes((n) => Math.max(0, n - 1));
      toast.show(e?.message ?? "Could not like", "error");
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    const res = await shareContent(
      `${post.author?.name ?? "Someone"} on Hello: ${post.caption || "Check this out!"}`,
      `hello://post/${post.id}`,
    );
    if (res === "copied") toast.show("Link copied to clipboard", "success");
  };

  const goProfile = () => post.author && router.push(`/user/${post.author.id}`);
  const goPost = () => router.push(`/post/${post.id}`);

  return (
    <View style={styles.card} testID={`post-card-${post.id}`}>
      <View style={styles.header}>
        <Pressable style={styles.authorRow} onPress={goProfile}>
          <Avatar path={post.author?.avatar_path} name={post.author?.name} size={40} />
          <View style={{ flexShrink: 1 }}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>{post.author?.name ?? "Unknown"}</Text>
              {post.author?.is_premium ? <SealCheck size={15} weight="fill" color={colors.brandSecondary} /> : null}
            </View>
            <Text style={styles.handle}>@{post.author?.username} · {timeAgo(post.created_at)}</Text>
          </View>
        </Pressable>
        {post.is_ad ? <View style={styles.adBadge}><Text style={styles.adText}>Ad</Text></View> : <DotsThree size={22} color={colors.muted} />}
      </View>

      <View style={styles.mediaWrap}>
        {post.media_type === "video" ? (
          <FeedVideo uri={uri} active={active} style={[styles.media, post.crop ? { aspectRatio: cropRatio(post.crop) } : null]} musicUrl={post.music?.preview_url} trimStart={post.trim_start} trimEnd={post.trim_end} />
        ) : (
          <Pressable onPress={onLike}>
            {uri ? (
              <Image source={{ uri }} style={styles.media} contentFit="cover" transition={200} />
            ) : (
              <View style={[styles.media, styles.mediaFallback]} />
            )}
          </Pressable>
        )}
        <LinearGradient colors={["transparent", "rgba(9,9,11,0.35)"]} style={styles.scrim} pointerEvents="none" />
        {filterColor(post.filter) ? <View pointerEvents="none" style={[styles.filterTint, { backgroundColor: filterColor(post.filter)! }]} /> : null}
        {post.overlay_text ? (
          <View pointerEvents="none" style={styles.overlayTextWrap}>
            <Text style={styles.overlayText}>{post.overlay_text}</Text>
          </View>
        ) : null}
        {post.music ? (
          <View style={styles.musicPill} pointerEvents="none" testID={`music-pill-${post.id}`}>
            <MusicNotes size={13} weight="fill" color={colors.onSurface} />
            <Text style={styles.musicPillText} numberOfLines={1}>{post.music.title} · {post.music.artist}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Pressable testID={`like-button-${post.id}`} onPress={onLike} style={styles.actionBtn} hitSlop={8}>
          <Heart size={26} weight={liked ? "fill" : "regular"} color={liked ? colors.brand : colors.onSurface} />
          <Text style={styles.actionCount}>{compact(likes)}</Text>
        </Pressable>
        <Pressable testID={`comment-button-${post.id}`} onPress={goPost} style={styles.actionBtn} hitSlop={8}>
          <ChatCircle size={25} color={colors.onSurface} />
          <Text style={styles.actionCount}>{compact(post.comments_count)}</Text>
        </Pressable>
        <Pressable testID={`share-button-${post.id}`} onPress={onShare} style={styles.actionBtn} hitSlop={8}>
          <PaperPlaneTilt size={24} color={colors.onSurface} />
        </Pressable>
        <View style={styles.viewsWrap} testID={`views-count-${post.id}`}>
          <Eye size={22} color={colors.muted} />
          <Text style={styles.viewsCount}>{compact(post.views_count ?? 0)}</Text>
        </View>
      </View>

      {post.caption ? (
        <Text style={styles.caption}>
          <Text style={styles.captionName}>{post.author?.username} </Text>
          {post.caption}
        </Text>
      ) : null}
      {post.comments_count > 0 ? (
        <Pressable onPress={goPost}>
          <Text style={styles.viewComments}>View all {compact(post.comments_count)} comments</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: { marginBottom: spacing.xl },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  authorRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, flexShrink: 1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  handle: { color: colors.muted, fontSize: 12, marginTop: 1 },
  adBadge: { backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.sm },
  adText: { color: colors.onBrandTertiary, fontSize: 11, fontWeight: "700" },
  mediaWrap: { marginHorizontal: spacing.lg, borderRadius: radius.lg, overflow: "hidden", backgroundColor: colors.surfaceSecondary },
  media: { width: "100%", aspectRatio: 4 / 5 },
  mediaFallback: { backgroundColor: colors.surfaceTertiary },
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: 80 },
  filterTint: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  overlayTextWrap: { position: "absolute", left: 0, right: 0, top: "42%", alignItems: "center", paddingHorizontal: spacing.lg },
  overlayText: { color: "#FFFFFF", fontSize: 24, fontWeight: "900", textAlign: "center", textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  musicPill: { position: "absolute", left: spacing.md, bottom: spacing.md, flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "70%", backgroundColor: "rgba(9,9,11,0.6)", paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill },
  musicPillText: { color: colors.onSurface, fontSize: 12, fontWeight: "600", flexShrink: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  actionCount: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  viewsWrap: { flexDirection: "row", alignItems: "center", gap: spacing.xs, marginLeft: "auto" },
  viewsCount: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  caption: { color: colors.onSurface, fontSize: 14, lineHeight: 20, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  captionName: { fontWeight: "700" },
  viewComments: { color: colors.muted, fontSize: 13, paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
}));
