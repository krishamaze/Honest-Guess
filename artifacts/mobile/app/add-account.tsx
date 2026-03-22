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
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useCreateAccount } from "@workspace/api-client-react";
import { getErrorMessage } from "@/utils/errorMessage";
import { PlatformBadge } from "@/components/PlatformBadge";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

type Platform = "instagram" | "threads";

const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  threads: "Threads",
};

const PLATFORM_HINTS: Record<string, string> = {
  instagram: "Uses Instagram Private API with your personal credentials.",
  threads: "Uses Threads API with your personal credentials.",
};

export default function AddAccountScreen() {
  const params = useLocalSearchParams<{ platform?: string }>();
  const platform = (params.platform as Platform) ?? "instagram";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const { mutateAsync: createAccount } = useCreateAccount();

  const handleConnect = async () => {
    if (!username.trim() || !password || !nickname.trim()) return;
    setLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await createAccount({
        data: {
          platform,
          username: username.trim().replace(/^@/, ""),
          password,
          nickname: nickname.trim(),
        },
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (err: unknown) {
      Alert.alert("Connection failed", getErrorMessage(err, "Could not connect account. Check your credentials."));
    } finally {
      setLoading(false);
    }
  };

  const canSubmit = username.trim() && password && nickname.trim() && !loading;

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.platformHeader}>
          <PlatformBadge platform={platform} size="md" />
          <Text style={styles.platformTitle}>{PLATFORM_NAMES[platform]}</Text>
        </View>

        <View style={styles.hintBox}>
          <Feather name="info" size={14} color="#8E8E93" />
          <Text style={styles.hintText}>
            {PLATFORM_HINTS[platform]} Your credentials are encrypted and stored locally.
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Username</Text>
          <View style={styles.inputWrap}>
            <Text style={styles.at}>@</Text>
            <TextInput
              style={styles.input}
              value={username}
              onChangeText={setUsername}
              placeholder={`your_${platform}_username`}
              placeholderTextColor="#48484A"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Password</Text>
          <View style={styles.inputWrap}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={password}
              onChangeText={setPassword}
              placeholder="Your password"
              placeholderTextColor="#48484A"
              secureTextEntry={!showPassword}
              returnKeyType="next"
            />
            <TouchableOpacity
              onPress={() => setShowPassword(!showPassword)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Feather name={showPassword ? "eye-off" : "eye"} size={18} color="#8E8E93" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Nickname</Text>
          <Text style={styles.sublabel}>A label for this account (e.g. "My IG", "Work Threads")</Text>
          <TextInput
            style={styles.inputSolo}
            value={nickname}
            onChangeText={setNickname}
            placeholder="e.g. My Instagram"
            placeholderTextColor="#48484A"
            returnKeyType="done"
            onSubmitEditing={handleConnect}
          />
        </View>

        <View style={styles.warningBox}>
          <Feather name="alert-triangle" size={14} color="#FF9F0A" />
          <Text style={styles.warningText}>
            Using personal credentials with third-party tools may violate the platform's Terms of Service. You are responsible for your account's compliance.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.connectBtn, !canSubmit && styles.btnDisabled]}
          onPress={handleConnect}
          disabled={!canSubmit}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <Feather name="link" size={16} color="#FFFFFF" />
              <Text style={styles.connectBtnText}>Connect Account</Text>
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
    gap: 18,
  },
  platformHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  platformTitle: {
    fontSize: 20,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  hintBox: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#1A1A1A",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#222222",
  },
  hintText: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    lineHeight: 18,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: "#C7C7CC",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  sublabel: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#48484A",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1A1A1A",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#2C2C2E",
    paddingHorizontal: 14,
    height: 50,
  },
  at: {
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
    marginRight: 4,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontFamily: "Inter_400Regular",
    color: "#FFFFFF",
    height: "100%",
  },
  inputSolo: {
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
  warningBox: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#FF9F0A11",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FF9F0A33",
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#FF9F0A",
    lineHeight: 17,
  },
  connectBtn: {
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
  connectBtnText: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
});
