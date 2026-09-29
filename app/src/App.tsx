import { DefaultTheme, NavigationContainer, type LinkingOptions, type Theme } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DATABASE_NAME, initDatabase } from './db/client';
import type { Db } from './db/types';
import { configureNotifications, onRappelOpened } from './features/credits/notifications';
import { useRappelsSync } from './features/credits/useRappelsSync';
import { copierAvantMiseAJour } from './features/sauvegarde/avantMiseAJour';
import { navigationRef } from './navigation/navigationRef';
import { RootNavigator } from './navigation/RootNavigator';
import type { RootStackParamList } from './navigation/types';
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

/**
 * The home-screen widgets open gestionferme://ajout/caisse (or /vente, /achat)
 * ?depuis=widget: the quick-add screen, above the app as it was left.
 */
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['gestionferme://'],
  config: {
    initialRouteName: 'Onglets',
    screens: {
      AjoutCaisse: 'ajout/caisse',
      AjoutVente: 'ajout/vente',
      AjoutAchat: 'ajout/achat',
    },
  },
};

/** Opens the database; an update that changes its layout first keeps a copy of his data. */
const ouvrirBase = (db: Db) => initDatabase(db, { avantMigration: copierAvantMiseAJour });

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
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={ouvrirBase}>
        <QueryClientProvider client={queryClient}>
          <RappelsSync />
          <NavigationContainer ref={navigationRef} theme={navigationTheme} linking={linking} onReady={onNavigationReady}>
            <RootNavigator />
          </NavigationContainer>
        </QueryClientProvider>
      </SQLiteProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}
