import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useListAccounts, type SocialAccount } from "@workspace/api-client-react";
import { PlatformBadge } from "@/components/PlatformBadge";
import { igService } from "@/services/instagram";
import { threadsService } from "@/services/threads";
import type { SessionRestoreResult } from "@/services/instagram";
import type { IgPost } from "@/types/instagram";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
}

function PostCard({
  post,
  accountNickname,
  onDelete,
}: {
  post: IgPost;
  accountNickname: string;
  onDelete: () => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardMeta}>
          <PlatformBadge platform={post.platform} size="md" />
          <Text style={styles.accountLabel}>{accountNickname}</Text>
        </View>
        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={onDelete}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="trash-2" size={16} color="#FF3B30" />
        </TouchableOpacity>
      </View>
      <Text style={styles.postText} numberOfLines={4}>{post.text}</Text>
      <View style={styles.cardFooter}>
        <View style={styles.statRow}>
          <Feather name="heart" size={13} color="#48484A" />
          <Text style={styles.stat}>{post.likesCount}</Text>
          <Feather name="message-circle" size={13} color="#48484A" />
          <Text style={styles.stat}>{post.commentsCount}</Text>
        </View>
        <Text style={styles.dateText}>{formatDate(post.createdAt)}</Text>
      </View>
    </View>
  );
}

export default function PostsScreen() {
  const insets = useSafeAreaInsets();
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [posts, setPosts] = useState<IgPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const { data: accountsData } = useListAccounts();
  const accounts: SocialAccount[] = accountsData ?? [];

  const activeAccountId = selectedAccountId ?? accounts[0]?.id ?? null;
  const activeAccount = accounts.find((a) => a.id === activeAccountId);

  const loadPosts = useCallback(async () => {
    if (!activeAccount) {
      setLoading(false);
      return;
    }
    try {
      let items: IgPost[] = [];
      if (activeAccount.platform === "instagram") {
        if (!igService.isLoggedIn()) {
          const restored: SessionRestoreResult = await igService.loginBySession(activeAccount.username);
          if (restored === "checkpoint" || !restored) {
            setLoading(false);
            return;
          }
        }
        items = await igService.getMyPosts();
      } else {
        if (!threadsService.isLoggedIn()) {
          await threadsService.loginBySession(activeAccount.username);
        }
        items = await threadsService.getPosts();
      }
      setPosts(items);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load posts";
      Alert.alert("Error", msg);
    } finally {
      setLoading(false);
    }
  }, [activeAccount]);

  useEffect(() => {
    if (accountsData !== undefined) {
      setLoading(true);
      loadPosts();
    }
  }, [activeAccountId, accountsData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadPosts();
    setRefreshing(false);
  }, [loadPosts]);

  const handleDelete = useCallback(
    (post: IgPost) => {
      Alert.alert("Delete Post", "Remove this post from your profile?", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            try {
              if (post.platform === "instagram") {
                await igService.deletePost(post.id);
              } else {
                await threadsService.deletePost(post.id);
              }
              setPosts((prev) => prev.filter((p) => p.id !== post.id));
            } catch {
              Alert.alert("Error", "Failed to delete post. Please try again.");
            }
          },
        },
      ]);
    },
    []
  );

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Posts</Text>
        <TouchableOpacity
          style={styles.newBtn}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push("/new-post");
          }}
        >
          <Feather name="plus" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {accounts.length === 0 ? (
        <View style={styles.centered}>
          <Feather name="grid" size={48} color="#2C2C2E" />
          <Text style={styles.emptyTitle}>No accounts connected</Text>
          <Text style={styles.emptySubtitle}>
            Connect Instagram or Threads in Settings to manage your posts.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.accountTabs}>
            {accounts.map((acc) => (
              <TouchableOpacity
                key={acc.id}
                style={[styles.accountTab, activeAccountId === acc.id && styles.accountTabActive]}
                onPress={() => setSelectedAccountId(acc.id)}
              >
                <PlatformBadge platform={acc.platform} size="sm" />
                <Text
                  style={[
                    styles.accountTabText,
                    activeAccountId === acc.id && styles.accountTabTextActive,
                  ]}
                >
                  {acc.nickname}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator color="#FFFFFF" />
            </View>
          ) : posts.length === 0 ? (
            <View style={styles.centered}>
              <Feather name="file-text" size={40} color="#2C2C2E" />
              <Text style={styles.emptyTitle}>No posts yet</Text>
              <Text style={styles.emptySubtitle}>
                Posts from {activeAccount?.nickname ?? "this account"} will appear here.
              </Text>
            </View>
          ) : (
            <FlatList
              data={posts}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <PostCard
                  post={item}
                  accountNickname={activeAccount?.nickname ?? ""}
                  onDelete={() => handleDelete(item)}
                />
              )}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFFFFF" />
              }
              contentContainerStyle={{
                padding: 16,
                gap: 12,
                paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 80,
              }}
              showsVerticalScrollIndicator={false}
            />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#080808",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
    paddingTop: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#181818",
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
  },
  newBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#1A1A1A",
    alignItems: "center",
    justifyContent: "center",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
    marginTop: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    textAlign: "center",
    lineHeight: 20,
  },
  accountTabs: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#181818",
  },
  accountTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "#1A1A1A",
    borderWidth: 1,
    borderColor: "#222222",
  },
  accountTabActive: {
    backgroundColor: "#2C2C2E",
    borderColor: "#3A3A3C",
  },
  accountTabText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "#8E8E93",
  },
  accountTabTextActive: {
    color: "#FFFFFF",
  },
  card: {
    backgroundColor: "#111111",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#1A1A1A",
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  accountLabel: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    color: "#8E8E93",
  },
  deleteBtn: {
    padding: 4,
  },
  postText: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#EBEBF5",
    lineHeight: 22,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stat: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
  dateText: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
});
