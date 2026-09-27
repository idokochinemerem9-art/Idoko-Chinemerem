import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CaretLeft, Heart, PaperPlaneRight } from "phosphor-react-native";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiFetch, mediaUrl } from "@/src/api";
import { Avatar } from "@/src/components/Avatar";
import { FeedVideo } from "@/src/components/FeedVideo";
import { useToast } from "@/src/components/Toast";
import { compact, timeAgo } from "@/src/format";
import { makeStyles, radius, spacing, useTheme } from "@/src/theme";
import type { Post } from "@/src/components/PostCard";

type Comment = { id: string; text: string; created_at: string; author: { id: string; username: string; name: string; avatar_path: string | null } | null };

export default function PostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const queryClient = useQueryClient();
  const postId = String(id);

  const [text, setText] = useState("");

  const postQuery = useQuery({ queryKey: ["post", postId], queryFn: async () => apiFetch<Post>(`/posts/${postId}`) });
  const commentsQuery = useQuery({ queryKey: ["comments", postId], queryFn: async () => apiFetch<{ comments: Comment[] }>(`/posts/${postId}/comments`) });

  const addComment = useMutation({
    mutationFn: async (t: string) => apiFetch<{ reward: number }>(`/posts/${postId}/comments`, { method: "POST", body: JSON.stringify({ text: t }) }),
    onSuccess: (res) => {
      setText("");
      queryClient.invalidateQueries({ queryKey: ["comments", postId] });
      queryClient.invalidateQueries({ queryKey: ["post", postId] });
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      if (res.reward > 0) toast.show("Reward earned for your comment! 💬", "success");
    },
    onError: (e: any) => toast.show(e?.message ?? "Could not comment", "error"),
  });

  const post = postQuery.data;

  const header = post ? (
    <View>
      <View style={styles.postHeader}>
        <Avatar path={post.author?.avatar_path} name={post.author?.name} size={40} />
        <View>
          <Text style={styles.name}>{post.author?.name}</Text>
          <Text style={styles.handle}>@{post.author?.username} · {timeAgo(post.created_at)}</Text>
        </View>
      </View>
      {post.media_type === "video" ? (
        <FeedVideo uri={mediaUrl(post.media_path)} active style={styles.media} />
      ) : (
        <Image source={{ uri: mediaUrl(post.media_path) }} style={styles.media} contentFit="cover" transition={200} />
      )}
      <View style={styles.metaRow}>
        <Heart size={20} weight={post.liked_by_me ? "fill" : "regular"} color={post.liked_by_me ? colors.brand : colors.onSurface} />
        <Text style={styles.metaText}>{compact(post.likes_count)} likes</Text>
      </View>
      {post.caption ? <Text style={styles.caption}><Text style={{ fontWeight: "700" }}>{post.author?.username} </Text>{post.caption}</Text> : null}
      <Text style={styles.commentsTitle}>Comments</Text>
    </View>
  ) : null;

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root} keyboardVerticalOffset={0}>
      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="back-button" onPress={() => router.back()} hitSlop={8}><CaretLeft size={24} weight="bold" color={colors.onSurface} /></Pressable>
        <Text style={styles.topTitle}>Post</Text>
        <View style={{ width: 24 }} />
      </View>

      {postQuery.isLoading ? (
        <View style={styles.center}><ActivityIndicator color={colors.brand} size="large" /></View>
      ) : (
        <FlatList
          data={commentsQuery.data?.comments ?? []}
          keyExtractor={(c) => c.id}
          ListHeaderComponent={header}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }}
          renderItem={({ item }) => (
            <View style={styles.comment} testID={`comment-${item.id}`}>
              <Avatar path={item.author?.avatar_path} name={item.author?.name} size={34} />
              <View style={{ flex: 1 }}>
                <Text style={styles.commentText}><Text style={{ fontWeight: "700" }}>{item.author?.username} </Text>{item.text}</Text>
                <Text style={styles.commentTime}>{timeAgo(item.created_at)}</Text>
              </View>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.noComments}>No comments yet. Be the first!</Text>}
        />
      )}

      <View style={[styles.inputBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        <TextInput
          testID="comment-input"
          value={text}
          onChangeText={setText}
          placeholder="Add a comment…"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />
        <Pressable
          testID="send-comment-button"
          onPress={() => text.trim() && addComment.mutate(text.trim())}
          disabled={addComment.isPending || !text.trim()}
          style={[styles.sendBtn, (!text.trim() || addComment.isPending) && { opacity: 0.5 }]}
        >
          <PaperPlaneRight size={20} weight="fill" color={colors.onBrandPrimary} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.surface },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  topTitle: { color: colors.onSurface, fontSize: 17, fontWeight: "700" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  postHeader: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  name: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  handle: { color: colors.muted, fontSize: 12 },
  media: { width: "100%", aspectRatio: 4 / 5, borderRadius: radius.lg, backgroundColor: colors.surfaceSecondary },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md },
  metaText: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  caption: { color: colors.onSurface, fontSize: 14, lineHeight: 20, marginTop: spacing.sm },
  commentsTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "700", marginTop: spacing.xl, marginBottom: spacing.sm },
  comment: { flexDirection: "row", gap: spacing.md, paddingVertical: spacing.md },
  commentText: { color: colors.onSurface, fontSize: 14, lineHeight: 20 },
  commentTime: { color: colors.muted, fontSize: 11, marginTop: 2 },
  noComments: { color: colors.muted, fontSize: 14, textAlign: "center", marginTop: spacing.lg },
  inputBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.divider, backgroundColor: colors.surface },
  input: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: 12, color: colors.onSurface, fontSize: 15 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
}));
