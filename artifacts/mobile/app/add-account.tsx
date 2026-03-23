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
import { useCreateAccount, useListAccounts } from "@workspace/api-client-react";
import { getErrorMessage } from "@/utils/errorMessage";
import { PlatformBadge } from "@/components/PlatformBadge";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { igService } from "@/services/instagram";
import { threadsService } from "@/services/threads";

type Platform = "instagram" | "threads";
type LoginStep = "credentials" | "two_factor" | "challenge";

const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  threads: "Threads",
};

const PLATFORM_COLORS: Record<string, string> = {
  instagram: "#E1306C",
  threads: "#AAAAAA",
};

export default function AddAccountScreen() {
  const params = useLocalSearchParams<{ platform?: string }>();
  const platform = (params.platform as Platform) ?? "instagram";

  const [step, setStep] = useState<LoginStep>("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [codeValue, setCodeValue] = useState("");
  const [twoFactorId, setTwoFactorId] = useState("");
  const [totpOn, setTotpOn] = useState(false);
  const [loading, setLoading] = useState(false);

  const { mutateAsync: createAccount } = useCreateAccount();
  const { refetch: refetchAccounts } = useListAccounts();

  const registerAndNavigate = async (resolvedUsername: string) => {
    const nick = nickname.trim() || resolvedUsername;
    try {
      await createAccount({
        data: { platform, username: resolvedUsername, nickname: nick },
      });
    } catch (err: unknown) {
      const msg = getErrorMessage(err, "");
      if (!msg.toLowerCase().includes("already")) {
        Alert.alert("Warning", `Logged in, but could not save account: ${msg}`);
      }
    }
    await refetchAccounts();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const handleConnectInstagram = async () => {
    const u = username.trim().replace(/^@/, "");
    if (!u || !password) return;
    setLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const result = await igService.login(u, password);
      if (result.type === "success") {
        await registerAndNavigate(igService.username || u);
      } else if (result.type === "two_factor" && result.twoFactorInfo) {
        setTwoFactorId(result.twoFactorInfo.twoFactorIdentifier);
        setTotpOn(result.twoFactorInfo.totpTwoFactorOn);
        setStep("two_factor");
      } else if (result.type === "challenge") {
        setStep("challenge");
      }
    } catch (err: unknown) {
      Alert.alert("Login failed", getErrorMessage(err, "Could not connect Instagram. Check your credentials."));
    } finally {
      setLoading(false);
    }
  };

  const handleConnectThreads = async () => {
    const u = username.trim().replace(/^@/, "");
    if (!u || !password) return;
    setLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await threadsService.login(u, password);
      await registerAndNavigate(threadsService.username || u);
    } catch (err: unknown) {
      Alert.alert("Login failed", getErrorMessage(err, "Could not connect Threads. Check your credentials."));
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = () => {
    if (platform === "instagram") handleConnectInstagram();
    else handleConnectThreads();
  };

  const handle2FA = async () => {
    if (!codeValue.trim()) return;
    setLoading(true);
    try {
      const u = username.trim().replace(/^@/, "");
      await igService.twoFactorLogin({
        username: u,
        verificationCode: codeValue.trim(),
        twoFactorIdentifier: twoFactorId,
        totpTwoFactorOn: totpOn,
      });
      await registerAndNavigate(igService.username || u);
    } catch (err: unknown) {
      Alert.alert("Verification failed", getErrorMessage(err, "Invalid verification code."));
    } finally {
      setLoading(false);
    }
  };

  const handleChallenge = async () => {
    if (!codeValue.trim()) return;
    setLoading(true);
    try {
      const u = username.trim().replace(/^@/, "");
      await igService.sendChallengeCode(codeValue.trim());
      await registerAndNavigate(igService.username || u);
    } catch (err: unknown) {
      Alert.alert("Verification failed", getErrorMessage(err, "Invalid security code."));
    } finally {
      setLoading(false);
    }
  };

  const canSubmit = username.trim() && password && !loading;

  if (step === "two_factor" || step === "challenge") {
    const title = step === "two_factor" ? "Two-Factor Auth" : "Security Check";
    const hint =
      step === "two_factor"
        ? totpOn
          ? "Enter the 6-digit code from your authenticator app."
          : "Enter the 6-digit code sent to your phone or email."
        : "Instagram sent a security code to verify your identity.";
    const onSubmit = step === "two_factor" ? handle2FA : handleChallenge;

    return (
      <KeyboardAvoidingView style={styles.container} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.platformHeader}>
            <PlatformBadge platform={platform} size="md" />
            <Text style={styles.platformTitle}>{title}</Text>
          </View>

          <View style={styles.hintBox}>
            <Feather name="shield" size={14} color="#8E8E93" />
            <Text style={styles.hintText}>{hint}</Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Verification Code</Text>
            <TextInput
              style={styles.inputSolo}
              value={codeValue}
              onChangeText={setCodeValue}
              placeholder="000000"
              placeholderTextColor="#48484A"
              keyboardType="number-pad"
              maxLength={8}
              autoFocus
            />
          </View>

          <TouchableOpacity
            style={[styles.connectBtn, { backgroundColor: "#0A84FF" }, !codeValue.trim() && styles.btnDisabled]}
            onPress={onSubmit}
            disabled={!codeValue.trim() || loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.connectBtnText}>Verify</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => { setStep("credentials"); setCodeValue(""); }}
          >
            <Text style={styles.backBtnText}>← Back to login</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.platformHeader}>
          <PlatformBadge platform={platform} size="md" />
          <Text style={styles.platformTitle}>{PLATFORM_NAMES[platform]}</Text>
        </View>

        <View style={styles.hintBox}>
          <Feather name="smartphone" size={14} color="#8E8E93" />
          <Text style={styles.hintText}>
            Your credentials are used on-device only to authenticate with {PLATFORM_NAMES[platform]}.
            Nothing is sent to or stored on any server.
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
          />
        </View>

        <View style={styles.warningBox}>
          <Feather name="alert-triangle" size={14} color="#FF9F0A" />
          <Text style={styles.warningText}>
            Using personal credentials with third-party tools may violate {PLATFORM_NAMES[platform]}&apos;s Terms of Service.
            You are responsible for your account&apos;s compliance.
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.connectBtn,
            { backgroundColor: PLATFORM_COLORS[platform] },
            !canSubmit && styles.btnDisabled,
          ]}
          onPress={handleConnect}
          disabled={!canSubmit}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <>
              <Feather name="log-in" size={16} color="#FFFFFF" />
              <Text style={styles.connectBtnText}>Connect {PLATFORM_NAMES[platform]}</Text>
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
  backBtn: {
    alignItems: "center",
    paddingVertical: 12,
  },
  backBtnText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#8E8E93",
  },
});
