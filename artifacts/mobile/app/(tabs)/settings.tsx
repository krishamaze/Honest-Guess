import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useListAccounts, useDeleteAccount, useListFriends, useDeleteFriend, type SocialAccount, type Friend } from "@workspace/api-client-react";
import { PlatformBadge } from "@/components/PlatformBadge";
import { igService } from "@/services/instagram";
import { threadsService } from "@/services/threads";

type Account = SocialAccount;

const PLATFORMS: Array<"instagram" | "threads"> = ["instagram", "threads"];
const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  threads: "Threads",
};
const PLATFORM_COLORS: Record<string, string> = {
  instagram: "#E1306C",
  threads: "#AAAAAA",
};

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState<"accounts" | "friends" | null>("accounts");

  const { data: accountsData, refetch: refetchAccounts } = useListAccounts();
  const { data: friendsData, refetch: refetchFriends } = useListFriends();
  const { mutateAsync: deleteAccount } = useDeleteAccount();
  const { mutateAsync: deleteFriend } = useDeleteFriend();

  const accounts: Account[] = accountsData ?? [];
  const friends: Friend[] = friendsData ?? [];

  const handleDeleteAccount = (account: Account) => {
    Alert.alert(
      "Disconnect Account",
      `Remove ${account.nickname} (${account.platform})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: async () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            try {
              await deleteAccount({ id: account.id });
              refetchAccounts();
            } catch {
              Alert.alert("Error", "Failed to disconnect account.");
            }
          },
        },
      ]
    );
  };

  const handleDeleteFriend = (friend: Friend) => {
    Alert.alert("Remove Contact", `Remove ${friend.displayName}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          try {
            await deleteFriend({ id: friend.id });
            refetchFriends();
          } catch {
            Alert.alert("Error", "Failed to remove contact.");
          }
        },
      },
    ]);
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const connectedPlatforms = accounts.map((a) => a.platform);

  return (
    <View style={[styles.container, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 80,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Accounts Section */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.sectionHeader}
            onPress={() => setExpanded(expanded === "accounts" ? null : "accounts")}
          >
            <Text style={styles.sectionTitle}>Accounts</Text>
            <Feather
              name={expanded === "accounts" ? "chevron-up" : "chevron-down"}
              size={18}
              color="#8E8E93"
            />
          </TouchableOpacity>

          {expanded === "accounts" && (
            <View style={styles.sectionBody}>
              {PLATFORMS.map((platform) => {
                const account = accounts.find((a) => a.platform === platform);
                const color = PLATFORM_COLORS[platform];
                return (
                  <View key={platform} style={styles.platformRow}>
                    <View style={styles.platformLeft}>
                      <View style={[styles.platformDot, { backgroundColor: color }]} />
                      <View>
                        <Text style={styles.platformName}>{PLATFORM_NAMES[platform]}</Text>
                        {account ? (
                          <Text style={styles.platformSub}>@{account.username} · {account.nickname}</Text>
                        ) : (
                          <Text style={[styles.platformSub, { color: "#48484A" }]}>Not connected</Text>
                        )}
                      </View>
                    </View>
                    {account ? (
                      <View style={styles.accountBtns}>
                        <TouchableOpacity
                          style={styles.editBtn}
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            router.push({
                              pathname: "/edit-account",
                              params: {
                                id: account.id.toString(),
                                platform: account.platform,
                                username: account.username,
                                nickname: account.nickname,
                              },
                            });
                          }}
                        >
                          <Feather name="edit-2" size={15} color="#0A84FF" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.disconnectBtn}
                          onPress={() => handleDeleteAccount(account)}
                        >
                          <Feather name="x" size={16} color="#FF3B30" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.connectBtn}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          router.push({ pathname: "/add-account", params: { platform } });
                        }}
                      >
                        <Text style={styles.connectBtnText}>Connect</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Contacts/Friends Section */}
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.sectionHeader}
            onPress={() => setExpanded(expanded === "friends" ? null : "friends")}
          >
            <Text style={styles.sectionTitle}>Contacts</Text>
            <View style={styles.sectionHeaderRight}>
              <TouchableOpacity
                style={styles.addBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push("/add-friend");
                }}
              >
                <Feather name="user-plus" size={16} color="#0A84FF" />
              </TouchableOpacity>
              <Feather
                name={expanded === "friends" ? "chevron-up" : "chevron-down"}
                size={18}
                color="#8E8E93"
              />
            </View>
          </TouchableOpacity>

          {expanded === "friends" && (
            <View style={styles.sectionBody}>
              {friends.length === 0 ? (
                <View style={styles.emptyRow}>
                  <Text style={styles.emptyText}>No contacts yet. Add contacts to group their platform handles.</Text>
                </View>
              ) : (
                friends.map((friend) => (
                  <View key={friend.id} style={styles.friendRow}>
                    <View style={styles.friendLeft}>
                      <View style={styles.friendAvatar}>
                        <Text style={styles.friendAvatarText}>
                          {friend.displayName.slice(0, 2).toUpperCase()}
                        </Text>
                      </View>
                      <View style={styles.friendInfo}>
                        <Text style={styles.friendName}>{friend.displayName}</Text>
                        <View style={styles.handleRow}>
                          {friend.handles.map((h) => (
                            <View key={h.id} style={styles.handlePill}>
                              <PlatformBadge platform={h.platform} size="sm" />
                              <Text style={styles.handleText}>@{h.handle}</Text>
                            </View>
                          ))}
                          {friend.handles.length === 0 && (
                            <Text style={styles.noHandles}>No handles linked</Text>
                          )}
                        </View>
                      </View>
                    </View>
                    <TouchableOpacity
                      style={styles.disconnectBtn}
                      onPress={() => handleDeleteFriend(friend)}
                    >
                      <Feather name="x" size={16} color="#FF3B30" />
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          )}
        </View>

        {/* Info Section */}
        <View style={[styles.section, { marginTop: 8 }]}>
          <View style={styles.infoRow}>
            <Feather name="shield" size={16} color="#48484A" />
            <Text style={styles.infoText}>
              Credentials are encrypted and stored locally. Your data never leaves this device's server.
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#080808",
  },
  header: {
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
  section: {
    marginHorizontal: 16,
    marginTop: 20,
    borderRadius: 14,
    backgroundColor: "#111111",
    borderWidth: 1,
    borderColor: "#1A1A1A",
    overflow: "hidden",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
  },
  sectionHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  sectionBody: {
    borderTopWidth: 1,
    borderTopColor: "#1A1A1A",
  },
  addBtn: {
    padding: 4,
  },
  platformRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#181818",
  },
  platformLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  platformDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  platformName: {
    fontSize: 15,
    fontFamily: "Inter_500Medium",
    color: "#FFFFFF",
  },
  platformSub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    marginTop: 2,
  },
  connectBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: "#0A84FF22",
    borderWidth: 1,
    borderColor: "#0A84FF55",
  },
  connectBtnText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "#0A84FF",
  },
  accountBtns: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  editBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#0A84FF11",
    alignItems: "center",
    justifyContent: "center",
  },
  disconnectBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FF3B3011",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyRow: {
    padding: 16,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
    lineHeight: 18,
  },
  friendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#181818",
  },
  friendLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  friendAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#2C2C2E",
    alignItems: "center",
    justifyContent: "center",
  },
  friendAvatarText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  friendInfo: {
    flex: 1,
    gap: 4,
  },
  friendName: {
    fontSize: 15,
    fontFamily: "Inter_500Medium",
    color: "#FFFFFF",
  },
  handleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  handlePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#1A1A1A",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  handleText: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
  },
  noHandles: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 14,
  },
  infoText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
    lineHeight: 18,
    flex: 1,
  },
});
