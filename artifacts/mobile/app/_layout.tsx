import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { setBaseUrl } from "@workspace/api-client-react";

setBaseUrl(`https://${process.env.EXPO_PUBLIC_DOMAIN}`);

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error: unknown) => {
        const status = (error as { status?: number })?.status;
        if (status === 503 || status === 401 || status === 404) return false;
        return failureCount < 1;
      },
      staleTime: 30_000,
    },
  },
});

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="conversation/[id]"
        options={{ headerShown: true, headerStyle: { backgroundColor: "#080808" }, headerTintColor: "#FFFFFF", headerTitleStyle: { fontFamily: "Inter_600SemiBold", fontSize: 16 } }}
      />
      <Stack.Screen
        name="compose"
        options={{ presentation: "modal", headerShown: true, headerStyle: { backgroundColor: "#111111" }, headerTintColor: "#FFFFFF", headerTitle: "New Message", headerTitleStyle: { fontFamily: "Inter_600SemiBold", fontSize: 16 } }}
      />
      <Stack.Screen
        name="new-post"
        options={{ presentation: "modal", headerShown: true, headerStyle: { backgroundColor: "#111111" }, headerTintColor: "#FFFFFF", headerTitle: "New Post", headerTitleStyle: { fontFamily: "Inter_600SemiBold", fontSize: 16 } }}
      />
      <Stack.Screen
        name="add-account"
        options={{ presentation: "modal", headerShown: true, headerStyle: { backgroundColor: "#111111" }, headerTintColor: "#FFFFFF", headerTitle: "Connect Account", headerTitleStyle: { fontFamily: "Inter_600SemiBold", fontSize: 16 } }}
      />
      <Stack.Screen
        name="add-friend"
        options={{ presentation: "modal", headerShown: true, headerStyle: { backgroundColor: "#111111" }, headerTintColor: "#FFFFFF", headerTitle: "Add Contact", headerTitleStyle: { fontFamily: "Inter_600SemiBold", fontSize: 16 } }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#080808" }}>
            <KeyboardProvider>
              <RootLayoutNav />
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
