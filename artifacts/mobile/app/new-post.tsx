import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { useListAccounts, type SocialAccount } from "@workspace/api-client-react";
import { getErrorMessage } from "@/utils/errorMessage";
import { PlatformBadge } from "@/components/PlatformBadge";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { igService } from "@/services/instagram";
import { threadsService } from "@/services/threads";

type Account = SocialAccount;

const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  threads: "Threads",
};

export default function NewPostScreen() {
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [postText, setPostText] = useState("");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  const { data: accountsData } = useListAccounts();

  const accounts: Account[] = accountsData ?? [];
  const activeAccountId = selectedAccountId ?? accounts[0]?.id ?? null;
  const activeAccount = accounts.find((a) => a.id === activeAccountId);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission required", "Allow access to your photo library to attach images.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
    }
  };

  const handlePost = async () => {
    if (!activeAccount || !postText.trim()) return;
    if (activeAccount.platform === "instagram" && !imageUri) return;
    setPosting(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (activeAccount.platform === "instagram") {
        if (!igService.isLoggedIn()) await igService.loginBySession(activeAccount.username);
        await igService.createPost(postText.trim(), imageUri!);
      } else {
        if (!threadsService.isLoggedIn()) await threadsService.loginBySession(activeAccount.username);
        await threadsService.createPost(postText.trim());
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (err: unknown) {
      Alert.alert("Post failed", getErrorMessage(err));
    } finally {
      setPosting(false);
    }
  };

  const isInstagram = activeAccount?.platform === "instagram";
  const canPost = postText.trim() && !posting && (!isInstagram || !!imageUri);

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {accounts.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="alert-circle" size={32} color="#48484A" />
            <Text style={styles.emptyText}>No accounts connected. Add one in Settings.</Text>
          </View>
        ) : (
          <>
            <View style={styles.accountPicker}>
              {accounts.map((acc) => (
                <TouchableOpacity
                  key={acc.id}
                  style={[styles.accountChip, acc.id === activeAccountId && styles.accountChipActive]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedAccountId(acc.id);
                  }}
                >
                  <PlatformBadge platform={acc.platform} size="sm" />
                  <Text style={[styles.chipText, acc.id === activeAccountId && styles.chipTextActive]}>
                    {acc.nickname}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {isInstagram && !imageUri && (
              <View style={styles.igWarning}>
                <Feather name="info" size={14} color="#E1306C" />
                <Text style={styles.igWarningText}>
                  Instagram requires an image to create a post.
                </Text>
              </View>
            )}

            <TextInput
              style={styles.textarea}
              value={postText}
              onChangeText={setPostText}
              placeholder={
                isInstagram
                  ? "Write a caption…"
                  : "What's on your mind?"
              }
              placeholderTextColor="#48484A"
              multiline
              textAlignVertical="top"
              autoFocus
              maxLength={2200}
            />

            <Text style={styles.charCount}>{postText.length}/2200</Text>

            {imageUri ? (
              <View style={styles.imagePreviewWrap}>
                <Image source={{ uri: imageUri }} style={styles.imagePreview} />
                <TouchableOpacity
                  style={styles.removeImage}
                  onPress={() => setImageUri(null)}
                >
                  <Feather name="x" size={14} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.imageBtn} onPress={pickImage}>
                <Feather name="image" size={18} color="#8E8E93" />
                <Text style={styles.imageBtnText}>
                  {isInstagram ? "Attach photo (required)" : "Attach photo (optional)"}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.postBtn, !canPost && styles.btnDisabled]}
              onPress={handlePost}
              disabled={!canPost}
            >
              {posting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Feather name="send" size={16} color="#FFFFFF" />
                  <Text style={styles.postBtnText}>
                    Publish to {PLATFORM_NAMES[activeAccount?.platform ?? "instagram"]}
                  </Text>
                </>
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
  content: {
    padding: 20,
    gap: 16,
  },
  empty: {
    alignItems: "center",
    gap: 12,
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    textAlign: "center",
  },
  accountPicker: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  accountChip: {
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
  accountChipActive: {
    backgroundColor: "#2C2C2E",
    borderColor: "#3A3A3C",
  },
  chipText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "#8E8E93",
  },
  chipTextActive: {
    color: "#FFFFFF",
  },
  igWarning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#E1306C11",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#E1306C33",
  },
  igWarningText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#E1306C",
    flex: 1,
  },
  textarea: {
    backgroundColor: "#1A1A1A",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#222222",
    padding: 16,
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
    minHeight: 160,
    lineHeight: 24,
  },
  charCount: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
    textAlign: "right",
    marginTop: -8,
  },
  imageBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#1A1A1A",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#222222",
    borderStyle: "dashed",
    padding: 14,
  },
  imageBtnText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
  },
  imagePreviewWrap: {
    position: "relative",
    borderRadius: 12,
    overflow: "hidden",
  },
  imagePreview: {
    width: "100%",
    height: 180,
    borderRadius: 12,
  },
  removeImage: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  postBtn: {
    backgroundColor: "#0A84FF",
    borderRadius: 14,
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  btnDisabled: {
    opacity: 0.4,
  },
  postBtnText: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
});
