import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import {
  useListAccounts,
  useListFriends,
  type SocialAccount,
  type Friend,
  type FriendHandle,
} from "@workspace/api-client-react";
import { igService } from "@/services/instagram";
import { getErrorMessage } from "@/utils/errorMessage";
import { PlatformBadge } from "@/components/PlatformBadge";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

type AppPlatform = "instagram" | "threads";
type Account = SocialAccount;

const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  threads: "Threads",
};

type Step = "platform" | "recipient" | "compose";

interface SelectedRecipient {
  handle: string;
  friendId: number | null;
  displayName: string;
}

export default function ComposeScreen() {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>("platform");
  const [selectedPlatform, setSelectedPlatform] = useState<AppPlatform | null>(null);
  const [recipient, setRecipient] = useState<SelectedRecipient | null>(null);
  const [manualHandle, setManualHandle] = useState("");
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);

  const { data: accountsData } = useListAccounts();
  const { data: friendsData } = useListFriends();

  const accounts: Account[] = accountsData ?? [];
  const friends: Friend[] = friendsData ?? [];
  const availablePlatforms: AppPlatform[] = accounts.map((a) => a.platform as AppPlatform);
  const selectedAccount = accounts.find((a) => a.platform === selectedPlatform);

  const platformFriends = useMemo(() => {
    if (!selectedPlatform) return [];
    return friends
      .map((f) => {
        const handle = f.handles.find((h: FriendHandle) => h.platform === selectedPlatform);
        if (!handle) return null;
        return { friend: f, handle };
      })
      .filter((x): x is { friend: Friend; handle: FriendHandle } => x !== null);
  }, [friends, selectedPlatform]);

  const handleSelectPlatform = (platform: AppPlatform) => {
    Haptics.selectionAsync();
    setSelectedPlatform(platform);
    setStep("recipient");
  };

  const handleSelectFriend = (friend: Friend, handle: FriendHandle) => {
    Haptics.selectionAsync();
    setRecipient({ handle: handle.handle, friendId: friend.id, displayName: friend.displayName });
    setStep("compose");
  };

  const handleManualContinue = () => {
    const h = manualHandle.trim().replace(/^@/, "");
    if (!h) return;
    Haptics.selectionAsync();
    setRecipient({ handle: h, friendId: null, displayName: `@${h}` });
    setStep("compose");
  };

  const handleSend = async () => {
    if (!selectedPlatform || !recipient || !messageText.trim()) return;
    if (selectedPlatform !== "instagram") {
      Alert.alert("Not supported", "Direct messages are only available on Instagram.");
      return;
    }
    setSending(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (!igService.isLoggedIn()) {
        const igAccount = accounts.find((a) => a.platform === "instagram");
        if (igAccount) await igService.loginBySession(igAccount.username);
      }
      await igService.sendNewMessage(recipient.handle, messageText.trim());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (err: unknown) {
      Alert.alert("Failed to send", getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior="padding"
      keyboardVerticalOffset={0}
    >
      <View style={styles.stepBar}>
        {(["platform", "recipient", "compose"] as Step[]).map((s, i) => (
          <View
            key={s}
            style={[
              styles.stepDot,
              step === s && styles.stepDotActive,
              (["recipient", "compose"].includes(step) && i === 0) && styles.stepDotDone,
              (step === "compose" && i === 1) && styles.stepDotDone,
            ]}
          />
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {step === "platform" && (
          <>
            <Text style={styles.stepLabel}>Choose platform</Text>
            <Text style={styles.stepSub}>Messages can only be sent on the same platform.</Text>
            <View style={styles.platformList}>
              {availablePlatforms.length === 0 ? (
                <View style={styles.noAccounts}>
                  <Feather name="alert-circle" size={24} color="#48484A" />
                  <Text style={styles.noAccountsText}>No accounts connected. Add accounts in Settings first.</Text>
                </View>
              ) : (
                availablePlatforms.map((p) => (
                  <View key={p}>
                    <TouchableOpacity
                      style={[
                        styles.platformCard,
                        p === "instagram" && styles.instagramCard,
                        p === "threads" && styles.threadsCard,
                        p === "threads" && styles.threadsCardDisabled,
                      ]}
                      onPress={() =>
                        p === "threads"
                          ? Alert.alert(
                              "Threads DMs Not Supported",
                              "The Threads API does not provide direct messaging access. You can still use Threads for posting.",
                              [{ text: "OK" }]
                            )
                          : handleSelectPlatform(p)
                      }
                    >
                      <PlatformBadge platform={p} size="md" />
                      <Text style={[styles.platformCardLabel, p === "threads" && styles.platformCardLabelDisabled]}>
                        {PLATFORM_NAMES[p]}
                      </Text>
                      {p === "threads" ? (
                        <Feather name="slash" size={16} color="#48484A" />
                      ) : (
                        <Feather name="chevron-right" size={18} color="#8E8E93" />
                      )}
                    </TouchableOpacity>
                    {p === "threads" && (
                      <View style={styles.dmWarning}>
                        <Feather name="info" size={12} color="#48484A" />
                        <Text style={styles.dmWarningText}>Threads DMs not available via the Threads API</Text>
                      </View>
                    )}
                  </View>
                ))
              )}
            </View>
          </>
        )}

        {step === "recipient" && (
          <>
            <View style={styles.backRow}>
              <TouchableOpacity onPress={() => setStep("platform")}>
                <Feather name="arrow-left" size={20} color="#FFFFFF" />
              </TouchableOpacity>
              <PlatformBadge platform={selectedPlatform!} size="md" />
              <Text style={styles.stepLabel2}>{PLATFORM_NAMES[selectedPlatform!]}</Text>
            </View>
            <Text style={styles.stepLabel}>Recipient</Text>

            {platformFriends.length > 0 && (
              <>
                <Text style={styles.sectionHeader}>From contacts</Text>
                {platformFriends.map(({ friend, handle }) => (
                  <TouchableOpacity
                    key={friend.id}
                    style={styles.friendRow}
                    onPress={() => handleSelectFriend(friend, handle)}
                  >
                    <View style={styles.friendAvatar}>
                      <Text style={styles.friendAvatarLetter}>
                        {friend.displayName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.friendInfo}>
                      <Text style={styles.friendName}>{friend.displayName}</Text>
                      <Text style={styles.friendHandle}>@{handle.handle}</Text>
                    </View>
                    <Feather name="chevron-right" size={16} color="#8E8E93" />
                  </TouchableOpacity>
                ))}
              </>
            )}

            <Text style={styles.sectionHeader}>Enter manually</Text>
            <View style={styles.inputWrap}>
              <Text style={styles.atSign}>@</Text>
              <TextInput
                style={styles.input}
                value={manualHandle}
                onChangeText={setManualHandle}
                placeholder="username"
                placeholderTextColor="#48484A"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="next"
                onSubmitEditing={handleManualContinue}
              />
            </View>
            <TouchableOpacity
              style={[styles.primaryBtn, !manualHandle.trim() && styles.btnDisabled]}
              onPress={handleManualContinue}
              disabled={!manualHandle.trim()}
            >
              <Text style={styles.primaryBtnText}>Continue</Text>
            </TouchableOpacity>
          </>
        )}

        {step === "compose" && (
          <>
            <View style={styles.backRow}>
              <TouchableOpacity onPress={() => { setRecipient(null); setStep("recipient"); }}>
                <Feather name="arrow-left" size={20} color="#FFFFFF" />
              </TouchableOpacity>
              <PlatformBadge platform={selectedPlatform!} size="md" />
              <Text style={styles.stepLabel2}>{recipient?.displayName}</Text>
            </View>
            <View style={styles.replyLock}>
              <Feather name="lock" size={13} color="#8E8E93" />
              <Text style={styles.replyLockText}>
                Sending via {PLATFORM_NAMES[selectedPlatform!]} ({selectedAccount?.nickname})
              </Text>
            </View>
            <TextInput
              style={styles.messageInput}
              value={messageText}
              onChangeText={setMessageText}
              placeholder="Write a message..."
              placeholderTextColor="#48484A"
              multiline
              textAlignVertical="top"
              autoFocus
            />
            <TouchableOpacity
              style={[styles.primaryBtn, (!messageText.trim() || sending) && styles.btnDisabled]}
              onPress={handleSend}
              disabled={!messageText.trim() || sending}
            >
              {sending ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.primaryBtnText}>Send Message</Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#111111",
  },
  stepBar: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
  },
  stepDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#2C2C2E",
  },
  stepDotActive: {
    backgroundColor: "#FFFFFF",
    width: 18,
  },
  stepDotDone: {
    backgroundColor: "#0A84FF",
  },
  content: {
    padding: 24,
    gap: 16,
  },
  stepLabel: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
  },
  stepLabel2: {
    fontSize: 15,
    fontFamily: "Inter_500Medium",
    color: "#FFFFFF",
  },
  stepSub: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    lineHeight: 20,
  },
  sectionHeader: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: "#48484A",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 4,
  },
  platformList: {
    gap: 10,
    marginTop: 8,
  },
  platformCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: "#1A1A1A",
    borderColor: "#222222",
  },
  instagramCard: {
    borderColor: "#E1306C33",
  },
  threadsCard: {
    borderColor: "#AAAAAA22",
  },
  threadsCardDisabled: {
    opacity: 0.55,
  },
  platformCardLabelDisabled: {
    color: "#8E8E93",
  },
  dmWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 2,
  },
  dmWarningText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
  platformCardLabel: {
    flex: 1,
    fontSize: 16,
    fontFamily: "Inter_500Medium",
    color: "#FFFFFF",
  },
  noAccounts: {
    alignItems: "center",
    gap: 10,
    paddingVertical: 24,
  },
  noAccountsText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    textAlign: "center",
    lineHeight: 20,
  },
  friendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#1A1A1A",
    borderWidth: 1,
    borderColor: "#2C2C2E",
  },
  friendAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#2C2C2E",
    alignItems: "center",
    justifyContent: "center",
  },
  friendAvatarLetter: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  friendInfo: {
    flex: 1,
  },
  friendName: {
    fontSize: 15,
    fontFamily: "Inter_500Medium",
    color: "#FFFFFF",
  },
  friendHandle: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1A1A1A",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2C2C2E",
    paddingHorizontal: 14,
  },
  atSign: {
    fontSize: 17,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    marginRight: 4,
  },
  input: {
    flex: 1,
    height: 48,
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
  },
  messageInput: {
    backgroundColor: "#1A1A1A",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2C2C2E",
    padding: 14,
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
    minHeight: 140,
    marginTop: 4,
  },
  replyLock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#1A1A1A",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  replyLockText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
  },
  primaryBtn: {
    backgroundColor: "#0A84FF",
    borderRadius: 14,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  primaryBtnText: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
});
