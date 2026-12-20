import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CloseButton } from '../components/CloseButton';
import { T } from '../components/ui';
import { AuthProvider, useAuth } from '../lib/auth';
import { DataProvider } from '../lib/data';
import { isConfigured } from '../lib/supabase';
import { colors, space } from '../theme';

// Opening a link or refreshing inside the app (e.g. /expense/123) still puts the tabs underneath,
// so there is always a Back button that leads home.
export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {isConfigured ? (
        <AuthProvider>
          <UserData>
            <Gate />
          </UserData>
        </AuthProvider>
      ) : (
        <SetupNeeded />
      )}
    </SafeAreaProvider>
  );
}

/** Fresh data state for each signed-in user (no leftovers after logout / switching numbers). */
function UserData({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return <DataProvider key={session?.user.id ?? 'signed-out'}>{children}</DataProvider>;
}

function Gate() {
  const { ready, session, profile } = useAuth();
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.brand} size="large" />
      </View>
    );
  }
  const signedIn = !!session;
  const onboarded = signedIn && !!profile?.name;

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontWeight: '700', color: colors.ink },
        headerTintColor: colors.brandDark,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="verify" options={{ title: '' }} />
      </Stack.Protected>

      <Stack.Protected guard={signedIn && !onboarded}>
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      </Stack.Protected>

      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="group/new" options={{ title: 'New group', presentation: 'modal', headerLeft: () => <CloseButton /> }} />
        <Stack.Screen name="group/[id]" options={{ title: '' }} />
        <Stack.Screen name="group/settings" options={{ title: 'Group settings' }} />
        <Stack.Screen name="friend/[phone]" options={{ title: '' }} />
        <Stack.Screen name="friend/add" options={{ title: 'Add friends', presentation: 'modal', headerLeft: () => <CloseButton /> }} />
        <Stack.Screen name="expense/new" options={{ title: 'Add expense', presentation: 'modal', headerLeft: () => <CloseButton /> }} />
        <Stack.Screen name="expense/[id]" options={{ title: 'Expense' }} />
        <Stack.Screen name="settle" options={{ title: 'Settle up', presentation: 'modal', headerLeft: () => <CloseButton /> }} />
      </Stack.Protected>
    </Stack>
  );
}

function SetupNeeded() {
  return (
    <ScrollView contentContainerStyle={{ padding: space(6), paddingTop: space(20) }} style={{ backgroundColor: colors.bg }}>
      <T v="title">Connect Supabase</T>
      <T style={{ marginTop: space(3), color: colors.sub }}>
        Copy .env.example to .env and fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY, then restart
        the dev server. The README walks through it.
      </T>
    </ScrollView>
  );
}
