import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/lib/auth';
import { C } from '@/ui/kit';

export default function Root() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerTintColor: C.ink, headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, contentStyle: { backgroundColor: C.bg }, headerTitleStyle: { fontWeight: '800' } }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="star/[id]" options={{ title: '' , headerTransparent: true, headerTintColor: '#fff' }} />
            <Stack.Screen name="post/[id]" options={{ title: 'Post' }} />
            <Stack.Screen name="new" options={{ title: 'Create', presentation: 'modal' }} />
            <Stack.Screen name="signin" options={{ title: 'Sign in', presentation: 'modal' }} />
            <Stack.Screen name="chat/[room]" options={{ title: 'Chat' }} />
            <Stack.Screen name="dm/[id]" options={{ title: 'Message' }} />
            <Stack.Screen name="alerts" options={{ title: 'Alerts' }} />
            <Stack.Screen name="wallet" options={{ title: 'Stars' }} />
            <Stack.Screen name="legal" options={{ title: 'Terms & Privacy' }} />
          </Stack>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
