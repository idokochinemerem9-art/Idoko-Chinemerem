import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LogBox, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/src/components/error-boundary";
import { ToastProvider } from "@/src/components/Toast";
import { AssistantProvider } from "@/src/assistant";
import { AssistantSheet } from "@/src/components/AssistantSheet";
import { AuthProvider } from "@/src/auth";
import { queryClient } from "@/src/query-client";

LogBox.ignoreAllLogs(true);

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <KeyboardProvider>
              <BottomSheetModalProvider>
                <AuthProvider>
                  <ToastProvider>
                    <AssistantProvider>
                    <View style={{ flex: 1, backgroundColor: "#09090B" }}>
                      <StatusBar style="light" />
                      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#09090B" } }}>
                        <Stack.Screen name="index" />
                        <Stack.Screen name="(auth)" />
                        <Stack.Screen name="(tabs)" />
                        <Stack.Screen name="premium" options={{ presentation: "modal" }} />
                        <Stack.Screen name="create-post" options={{ presentation: "modal" }} />
                        <Stack.Screen name="withdraw" options={{ presentation: "modal" }} />
                        <Stack.Screen name="marketplace" options={{ presentation: "modal" }} />
                        <Stack.Screen name="partner" options={{ presentation: "modal" }} />
                        <Stack.Screen name="settings" />
                        <Stack.Screen name="edit-profile" options={{ presentation: "modal" }} />
                        <Stack.Screen name="connections/[userId]" />
                        <Stack.Screen name="admin" />
                      </Stack>
                      <AssistantSheet />
                    </View>
                    </AssistantProvider>
                  </ToastProvider>
                </AuthProvider>
              </BottomSheetModalProvider>
            </KeyboardProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
