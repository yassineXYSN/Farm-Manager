import { DefaultTheme, NavigationContainer, type LinkingOptions, type Theme } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SQLiteProvider } from 'expo-sqlite';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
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
import { colors, fonts } from './theme';
import { rafraichirWidgetStats } from './widgets/rafraichirStats';

// Keep the splash up until the faces are loaded: no flash of the system font.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Each weight is its own family on Android (see theme.ts → fonts). */
const FONT_FILES = {
  [fonts.regular]: require('@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf'),
  [fonts.medium]: require('@expo-google-fonts/barlow/500Medium/Barlow_500Medium.ttf'),
  [fonts.semibold]: require('@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf'),
  [fonts.bold]: require('@expo-google-fonts/barlow/700Bold/Barlow_700Bold.ttf'),
  [fonts.condensed]: require('@expo-google-fonts/barlow-condensed/600SemiBold/BarlowCondensed_600SemiBold.ttf'),
  [fonts.condensedBold]: require('@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf'),
  [fonts.condensedHeavy]: require('@expo-google-fonts/barlow-condensed/800ExtraBold/BarlowCondensed_800ExtraBold.ttf'),
};

// All data is local SQLite: never pause a query waiting for a network
// connection, and don't retry a query that failed deterministically.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', retry: false },
    mutations: { networkMode: 'always' },
  },
});

// Every write the app makes redraws the « Chiffres » widget on the home screen.
queryClient.getMutationCache().subscribe((event) => {
  if (event.type === 'updated' && event.action.type === 'success') {
    rafraichirWidgetStats();
  }
});

const navigationTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.background,
    text: colors.text,
    border: colors.border,
  },
};

/**
 * The home-screen widgets open gestionferme://ajout/caisse (or /vente, /achat,
 * /stock, /pointage) ?depuis=widget: the quick-add screen (for /pointage, the
 * day's attendance), above the app as it was left. The « Chiffres » widget
 * opens gestionferme://accueil: the Accueil tab.
 */
const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['gestionferme://'],
  config: {
    initialRouteName: 'Onglets',
    screens: {
      Onglets: { screens: { Accueil: 'accueil' } },
      AjoutCaisse: 'ajout/caisse',
      AjoutVente: 'ajout/vente',
      AjoutAchat: 'ajout/achat',
      AjoutStock: 'ajout/stock',
      Pointage: 'ajout/pointage',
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
  // A font that fails to load falls back to the system face rather than blocking the app.
  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const ready = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [ready]);

  useEffect(() => {
    configureNotifications().catch((error: unknown) => console.warn('Notifications non configurées', error));
    return () => stopListening.current?.();
  }, []);

  // A tapped reminder opens its credit, once the screens can be navigated.
  const onNavigationReady = () => {
    stopListening.current ??= onRappelOpened((creditId) => navigationRef.navigate('CreditDetail', { creditId }));
  };

  if (!ready) {
    return null;
  }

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
