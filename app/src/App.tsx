import { DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DATABASE_NAME, initDatabase } from './db/client';
import { configureNotifications, onRappelOpened } from './features/credits/notifications';
import { useRappelsSync } from './features/credits/useRappelsSync';
import { navigationRef } from './navigation/navigationRef';
import { RootNavigator } from './navigation/RootNavigator';
import { colors } from './theme';

// All data is local SQLite: never pause a query waiting for a network
// connection, and don't retry a query that failed deterministically.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', retry: false },
    mutations: { networkMode: 'always' },
  },
});

const navigationTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
  },
};

/** Keeps the phone's credit reminders in step with the data (see useRappelsSync). */
function RappelsSync() {
  useRappelsSync();
  return null;
}

export default function App() {
  const stopListening = useRef<(() => void) | null>(null);

  useEffect(() => {
    configureNotifications().catch((error: unknown) => console.warn('Notifications non configurées', error));
    return () => stopListening.current?.();
  }, []);

  // A tapped reminder opens its credit, once the screens can be navigated.
  const onNavigationReady = () => {
    stopListening.current ??= onRappelOpened((creditId) => navigationRef.navigate('CreditDetail', { creditId }));
  };

  return (
    <SafeAreaProvider>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase}>
        <QueryClientProvider client={queryClient}>
          <RappelsSync />
          <NavigationContainer ref={navigationRef} theme={navigationTheme} onReady={onNavigationReady}>
            <RootNavigator />
          </NavigationContainer>
        </QueryClientProvider>
      </SQLiteProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
