import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
} from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useCreateFriend, useAddFriendHandle } from "@workspace/api-client-react";
import { getErrorMessage } from "@/utils/errorMessage";
import { PlatformBadge } from "@/components/PlatformBadge";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

type Platform = "instagram" | "threads";

export default function AddFriendScreen() {
  const [displayName, setDisplayName] = useState("");
  const [igHandle, setIgHandle] = useState("");
  const [threadsHandle, setThreadsHandle] = useState("");
  const [loading, setLoading] = useState(false);

  const { mutateAsync: createFriend } = useCreateFriend();
  const { mutateAsync: addHandle } = useAddFriendHandle();

  const handleSave = async () => {
    if (!displayName.trim()) return;
    setLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const friend = await createFriend({ data: { displayName: displayName.trim() } });
      const friendId = friend.id;

      const handlePromises: Promise<unknown>[] = [];

      if (igHandle.trim()) {
        handlePromises.push(
          addHandle({
            id: friendId,
            data: { platform: "instagram", handle: igHandle.trim().replace(/^@/, "") },
          })
        );
      }
      if (threadsHandle.trim()) {
        handlePromises.push(
          addHandle({
            id: friendId,
            data: { platform: "threads", handle: threadsHandle.trim().replace(/^@/, "") },
          })
        );
      }

      await Promise.all(handlePromises);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (err: unknown) {
      Alert.alert("Error", getErrorMessage(err, "Failed to save contact."));
    } finally {
      setLoading(false);
    }
  };

  const canSave = displayName.trim() && !loading;

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Text style={styles.label}>Display Name</Text>
          <TextInput
            style={styles.input}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="e.g. John Smith"
            placeholderTextColor="#48484A"
            returnKeyType="next"
            autoFocus
          />
        </View>

        <Text style={styles.sectionTitle}>Platform Handles</Text>
        <Text style={styles.sectionSub}>Link this contact's accounts across platforms. Leave blank if unknown.</Text>

        <View style={styles.handleRow}>
          <PlatformBadge platform="instagram" size="md" />
          <View style={styles.handleInputWrap}>
            <Text style={styles.at}>@</Text>
            <TextInput
              style={styles.handleInput}
              value={igHandle}
              onChangeText={setIgHandle}
              placeholder="instagram_handle"
              placeholderTextColor="#48484A"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
            />
          </View>
        </View>

        <View style={styles.handleRow}>
          <PlatformBadge platform="threads" size="md" />
          <View style={styles.handleInputWrap}>
            <Text style={styles.at}>@</Text>
            <TextInput
              style={styles.handleInput}
              value={threadsHandle}
              onChangeText={setThreadsHandle}
              placeholder="threads_handle"
              placeholderTextColor="#48484A"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleSave}
            />
          </View>
        </View>

        <TouchableOpacity
          style={[styles.saveBtn, !canSave && styles.btnDisabled]}
          onPress={handleSave}
          disabled={!canSave}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <Feather name="user-check" size={16} color="#FFFFFF" />
              <Text style={styles.saveBtnText}>Save Contact</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#111111",
  },
  content: {
    padding: 24,
    gap: 16,
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: "#C7C7CC",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: "#1A1A1A",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2C2C2E",
    paddingHorizontal: 14,
    height: 50,
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
    marginTop: 4,
  },
  sectionSub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    lineHeight: 18,
    marginTop: -8,
  },
  handleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  handleInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1A1A1A",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2C2C2E",
    paddingHorizontal: 12,
    height: 48,
  },
  at: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    marginRight: 4,
  },
  handleInput: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
  },
  saveBtn: {
    backgroundColor: "#0A84FF",
    borderRadius: 14,
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  saveBtnText: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
});
