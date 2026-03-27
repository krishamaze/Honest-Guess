import React, { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
} from "react-native";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { getErrorMessage } from "@/utils/errorMessage";
import { PlatformBadge } from "@/components/PlatformBadge";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useLayoutEffect } from "react";
import { igService } from "@/services/instagram";
import type { IgMessage } from "@/types/instagram";

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });
}

function formatDateGroup(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const days = Math.floor(diff / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString("en", { weekday: "long", month: "short", day: "numeric" });
}

function MessageBubble({ msg, showDate }: { msg: IgMessage; showDate: boolean }) {
  const isMe = msg.isFromMe;
  return (
    <View>
      {showDate && (
        <Text style={styles.dateHeader}>{formatDateGroup(msg.sentAt)}</Text>
      )}
      <View style={[styles.bubbleRow, isMe ? styles.bubbleRowMe : styles.bubbleRowThem]}>
        {!isMe && (
          <View style={styles.senderTag}>
            <PlatformBadge platform={msg.platform} size="sm" />
          </View>
        )}
        <View style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleThem]}>
          {!isMe && <Text style={styles.senderName}>{msg.senderName}</Text>}
          <Text style={[styles.bubbleText, isMe ? styles.bubbleTextMe : styles.bubbleTextThem]}>
            {msg.text || ""}
          </Text>
          <View style={styles.bubbleMeta}>
            {isMe && <PlatformBadge platform={msg.platform} size="sm" />}
            <Text style={styles.bubbleTime}>{formatTime(msg.sentAt)}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

export default function ConversationScreen() {
  const params = useLocalSearchParams<{
    id: string;
    platform: string;
    accountId: string;
    participantName: string;
    accountNickname: string;
  }>();

  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<IgMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const platform = params.platform as "instagram" | "threads";
  const isThreads = platform === "threads";

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <View style={styles.headerTitle}>
          <PlatformBadge platform={platform} size="sm" />
          <Text style={styles.headerName} numberOfLines={1}>{params.participantName}</Text>
        </View>
      ),
      headerRight: () => (
        <Text style={styles.headerSub}>{params.accountNickname}</Text>
      ),
    });
  }, [navigation, params, platform]);

  const loadMessages = useCallback(async () => {
    if (isThreads) {
      setLoading(false);
      return;
    }
    try {
      const items = await igService.getMessages(params.id);
      // Fix 3: merge API items with any MQTT messages already in state.
      // Prevents in-flight MQTT messages being wiped when the API response lands.
      setMessages((prev) => {
        const merged = [...items];
        for (const m of prev) {
          if (!merged.some((x) => x.id === m.id)) merged.push(m);
        }
        return merged.sort(
          (a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime(),
        );
      });
    } catch (err: unknown) {
      Alert.alert("Error", getErrorMessage(err, "Could not load messages."));
    } finally {
      setLoading(false);
    }
  }, [params.id, isThreads]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Subscribe to real-time incoming messages via MQTT
  useEffect(() => {
    if (isThreads) return;
    const unsubscribe = igService.onNewMessage(({ threadId, message }) => {
      if (threadId !== params.id) return;
      setMessages((prev) => {
        // Avoid duplicate if message already in list
        if (prev.some((m) => m.id === message.id)) return prev;
        return [message, ...prev];
      });
    });
    return unsubscribe;
  }, [params.id, isThreads]);

  const handleSend = useCallback(async () => {
    if (!replyText.trim() || sending) return;
    setSending(true);
    const text = replyText.trim();
    setReplyText("");
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const sent = await igService.sendMessage(params.id, text);
      setMessages((prev) => [sent, ...prev]);
    } catch (err: unknown) {
      setReplyText(text);
      Alert.alert("Send failed", getErrorMessage(err));
    } finally {
      setSending(false);
    }
  }, [replyText, sending, params.id]);

  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;

  // messages from API are newest-first. FlatList inverted puts index-0 (newest) at bottom. No reverse needed.
  const displayMessages = messages;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior="padding"
      keyboardVerticalOffset={0}
    >
      {isThreads && (
        <View style={styles.threadsDmBanner}>
          <Feather name="info" size={13} color="#8E8E93" />
          <Text style={styles.threadsDmBannerText}>
            Threads does not support direct messaging via API. Replies are unavailable.
          </Text>
        </View>
      )}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : displayMessages.length === 0 ? (
        <View style={styles.centered}>
          <Feather name="message-circle" size={40} color="#2C2C2E" />
          <Text style={styles.emptyText}>
            {isThreads
              ? "Threads DMs are not supported by the Threads API."
              : "No messages yet. Send the first one!"}
          </Text>
        </View>
      ) : (
        <FlatList
          data={displayMessages}
          keyExtractor={(item) => item.id}
          inverted
          renderItem={({ item, index }) => {
            const nextMsg = displayMessages[index + 1];
            const showDate = !nextMsg || formatDateGroup(item.sentAt) !== formatDateGroup(nextMsg.sentAt);
            return <MessageBubble msg={item} showDate={showDate} />;
          }}
          contentContainerStyle={{ padding: 12, gap: 4 }}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        />
      )}

      {isThreads ? (
        <View style={[styles.inputBarDisabled, { paddingBottom: bottomPad + 8 }]}>
          <Feather name="slash" size={16} color="#48484A" />
          <Text style={styles.inputBarDisabledText}>Replies unavailable on Threads</Text>
        </View>
      ) : (
        <View style={[styles.inputBar, { paddingBottom: bottomPad + 8 }]}>
          <View style={styles.replyLockBadge}>
            <Feather name="lock" size={11} color="#8E8E93" />
            <PlatformBadge platform={platform} size="sm" />
          </View>
          <TextInput
            style={styles.replyInput}
            value={replyText}
            onChangeText={setReplyText}
            placeholder="Reply on Instagram…"
            placeholderTextColor="#48484A"
            returnKeyType="send"
            onSubmitEditing={handleSend}
            multiline
            maxLength={1000}
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!replyText.trim() || sending) && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!replyText.trim() || sending}
          >
            {sending ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Feather name="send" size={18} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#080808",
  },
  headerTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerName: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
    maxWidth: 160,
  },
  headerSub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    marginRight: 8,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 32,
  },
  emptyText: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
    textAlign: "center",
  },
  dateHeader: {
    textAlign: "center",
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    color: "#48484A",
    marginVertical: 8,
  },
  bubbleRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginVertical: 2,
    gap: 4,
  },
  bubbleRowMe: {
    justifyContent: "flex-end",
  },
  bubbleRowThem: {
    justifyContent: "flex-start",
  },
  senderTag: {
    marginBottom: 4,
  },
  bubble: {
    maxWidth: "78%",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  bubbleMe: {
    backgroundColor: "#1C1C1E",
    borderBottomRightRadius: 4,
  },
  bubbleThem: {
    backgroundColor: "#2C2C2E",
    borderBottomLeftRadius: 4,
  },
  senderName: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: "#8E8E93",
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
    fontFamily: "Inter_400Regular",
  },
  bubbleTextMe: {
    color: "#EBEBF5",
  },
  bubbleTextThem: {
    color: "#FFFFFF",
  },
  bubbleMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 2,
  },
  bubbleTime: {
    fontSize: 10,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#1A1A1A",
    backgroundColor: "#080808",
    gap: 8,
  },
  replyLockBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingBottom: 12,
  },
  replyInput: {
    flex: 1,
    backgroundColor: "#1A1A1A",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
    maxHeight: 120,
    borderWidth: 1,
    borderColor: "#2C2C2E",
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0A84FF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  sendBtnDisabled: {
    backgroundColor: "#1A1A1A",
  },
  threadsDmBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#1A1A1A",
    borderBottomWidth: 1,
    borderBottomColor: "#2C2C2E",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  threadsDmBannerText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    lineHeight: 17,
  },
  inputBarDisabled: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#1A1A1A",
    backgroundColor: "#080808",
  },
  inputBarDisabledText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
});
