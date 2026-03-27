import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useListAccounts } from "@workspace/api-client-react";
import { PlatformBadge } from "@/components/PlatformBadge";
import { igService } from "@/services/instagram";
import type { IgConversation } from "@/types/instagram";
import type { SessionRestoreResult } from "@/services/instagram";

function formatTime(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString("en", { month: "short", day: "numeric" });
}

function ConversationRow({ item }: { item: IgConversation }) {
  const handlePress = useCallback(() => {
    Haptics.selectionAsync();
    router.push({
      pathname: "/conversation/[id]",
      params: {
        id: item.id,
        platform: item.platform,
        accountId: String(item.accountId),
        participantName: item.participantName,
        accountNickname: item.accountNickname,
      },
    });
  }, [item]);

  const initials = item.participantName
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const avatarColor = item.platform === "instagram" ? "#E1306C22" : "#AAAAAA22";
  const avatarBorder = item.platform === "instagram" ? "#E1306C44" : "#AAAAAA44";
  const avatarText = item.platform === "instagram" ? "#E1306C" : "#AAAAAA";

  return (
    <TouchableOpacity style={styles.row} onPress={handlePress} activeOpacity={0.65}>
      <View style={[styles.avatar, { backgroundColor: avatarColor, borderColor: avatarBorder }]}>
        <Text style={[styles.avatarText, { color: avatarText }]}>{initials || "?"}</Text>
      </View>
      <View style={styles.rowContent}>
        <View style={styles.rowTop}>
          <View style={styles.rowLeft}>
            <Text style={styles.participantName} numberOfLines={1}>{item.participantName}</Text>
            <PlatformBadge platform={item.platform} size="sm" />
          </View>
          <Text style={styles.time}>{formatTime(item.lastMessageAt)}</Text>
        </View>
        <View style={styles.rowBottom}>
          <Text style={[styles.snippet, item.unreadCount > 0 && styles.snippetUnread]} numberOfLines={1}>
            {item.snippet || "No messages yet"}
          </Text>
          {item.unreadCount > 0 && (
            <View style={styles.unreadBadge}>
              <Text style={styles.unreadText}>{item.unreadCount > 9 ? "9+" : item.unreadCount}</Text>
            </View>
          )}
        </View>
        <Text style={styles.accountNickname}>{item.accountNickname}</Text>
      </View>
    </TouchableOpacity>
  );
}

export default function InboxScreen() {
  const insets = useSafeAreaInsets();
  const [conversations, setConversations] = useState<IgConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: accountsData } = useListAccounts();
  const accounts = accountsData ?? [];

  const loadInbox = useCallback(async () => {
    const igAccount = accounts.find((a) => a.platform === "instagram");
    if (!igAccount) {
      setError("no_account");
      setLoading(false);
      return;
    }

    try {
      if (!igService.isLoggedIn()) {
        const restored: SessionRestoreResult = await igService.loginBySession(igAccount.username);
        if (restored === "checkpoint") {
          setError("checkpoint");
          setLoading(false);
          return;
        }
        if (!restored) {
          setError("not_logged_in");
          setLoading(false);
          return;
        }
      }
      const items = await igService.getInbox();
      const withId = items.map((c) => ({ ...c, accountId: igAccount.id }));
      setConversations(withId);
      setError(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load inbox";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [accounts]);

  useEffect(() => {
    if (accounts.length > 0) {
      loadInbox();
    } else if (accountsData !== undefined) {
      setError("no_account");
      setLoading(false);
    }
  }, [accountsData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadInbox();
    setRefreshing(false);
  }, [loadInbox]);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const noAccount = error === "no_account";
  const notLoggedIn = error === "not_logged_in";

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Inbox</Text>
        <TouchableOpacity
          style={styles.composeBtn}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.push("/compose");
          }}
        >
          <Feather name="edit" size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color="#FFFFFF" />
          <Text style={styles.emptySubtitle}>Loading your inbox…</Text>
        </View>
      ) : noAccount ? (
        <View style={styles.centered}>
          <Feather name="wifi-off" size={40} color="#48484A" />
          <Text style={styles.emptyTitle}>No account connected</Text>
          <Text style={styles.emptySubtitle}>Add Instagram in Settings to see your messages.</Text>
          <TouchableOpacity
            style={styles.settingsBtn}
            onPress={() => router.push("/(tabs)/settings")}
          >
            <Text style={styles.settingsBtnText}>Go to Settings</Text>
          </TouchableOpacity>
        </View>
      ) : error === "checkpoint" ? (
        <View style={styles.centered}>
          <Feather name="shield" size={40} color="#48484A" />
          <Text style={styles.emptyTitle}>Security check required</Text>
          <Text style={styles.emptySubtitle}>
            Instagram needs to verify your account. Reconnect in Settings.
          </Text>
          <TouchableOpacity style={styles.settingsBtn} onPress={() => router.push("/(tabs)/settings")}>
            <Text style={styles.settingsBtnText}>Go to Settings</Text>
          </TouchableOpacity>
        </View>
      ) : notLoggedIn ? (
        <View style={styles.centered}>
          <Feather name="log-in" size={40} color="#48484A" />
          <Text style={styles.emptyTitle}>Session expired</Text>
          <Text style={styles.emptySubtitle}>Re-connect your Instagram account in Settings.</Text>
          <TouchableOpacity
            style={styles.settingsBtn}
            onPress={() => router.push("/(tabs)/settings")}
          >
            <Text style={styles.settingsBtnText}>Go to Settings</Text>
          </TouchableOpacity>
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Feather name="alert-circle" size={40} color="#48484A" />
          <Text style={styles.emptyTitle}>Could not load inbox</Text>
          <Text style={styles.emptySubtitle}>{error}</Text>
          <TouchableOpacity style={styles.settingsBtn} onPress={loadInbox}>
            <Text style={styles.settingsBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : conversations.length === 0 ? (
        <View style={styles.centered}>
          <Feather name="inbox" size={48} color="#2C2C2E" />
          <Text style={styles.emptyTitle}>No messages yet</Text>
          <Text style={styles.emptySubtitle}>Messages from your connected accounts will appear here.</Text>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => `${item.platform}:${item.id}`}
          renderItem={({ item }) => <ConversationRow item={item} />}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FFFFFF" />
          }
          contentContainerStyle={{
            paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 80,
          }}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          showsVerticalScrollIndicator={false}
        />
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
  composeBtn: {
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
  settingsBtn: {
    marginTop: 8,
    backgroundColor: "#1A1A1A",
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  settingsBtnText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    color: "#0A84FF",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
  },
  rowContent: {
    flex: 1,
    gap: 3,
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flex: 1,
  },
  participantName: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
    flexShrink: 1,
  },
  time: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
    marginLeft: 4,
  },
  rowBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  snippet: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    flex: 1,
  },
  snippetUnread: {
    color: "#C7C7CC",
    fontFamily: "Inter_500Medium",
  },
  accountNickname: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
  unreadBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#0A84FF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    marginLeft: 4,
  },
  unreadText: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
  },
  separator: {
    height: 1,
    backgroundColor: "#111111",
    marginLeft: 76,
  },
});
