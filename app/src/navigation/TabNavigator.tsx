import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { StyleSheet, Text, View } from 'react-native';

import { HeaderIconButton } from '../components/HeaderIconButton';
import { ApprovisionnementScreen } from '../features/approvisionnement/ApprovisionnementScreen';
import { AccueilScreen } from '../features/accueil/AccueilScreen';
import { CaissesScreen } from '../features/caisses/CaissesScreen';
import { CreditsScreen } from '../features/credits/CreditsScreen';
import { StockScreen } from '../features/stock/StockScreen';
import { VentesScreen } from '../features/ventes/VentesScreen';
import { colors, fonts, radii } from '../theme';
import { BottomBar } from './BottomBar';
import { headerOptions } from './headerOptions';
import type { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

/** The app's name printed like a sack label, on the Accueil header. */
function Wordmark() {
  return (
    <View style={styles.wordmark} accessibilityRole="header" accessibilityLabel="Firemti, accueil">
      <Text style={styles.wordmarkText}>FIREMTI</Text>
    </View>
  );
}

function SettingsButton() {
  const navigation = useNavigation();
  return (
    <View style={styles.headerRight}>
      <HeaderIconButton icon="cog-outline" label="Paramètres" onPress={() => navigation.navigate('Parametres')} />
    </View>
  );
}

export function TabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={{
        ...headerOptions,
        headerRight: () => <SettingsButton />,
      }}
      tabBar={(props) => <BottomBar {...props} />}
    >
      <Tab.Screen
        name="Accueil"
        component={AccueilScreen}
        options={{ title: 'Accueil', headerTitle: () => <Wordmark /> }}
      />
      <Tab.Screen
        name="Caisses"
        component={CaissesScreen}
        options={{ title: 'Caisses' }}
      />
      <Tab.Screen
        name="Ventes"
        component={VentesScreen}
        options={{ title: 'Ventes' }}
      />
      <Tab.Screen
        name="Approvisionnement"
        component={ApprovisionnementScreen}
        // Full word does not fit under a tab icon on a phone; the header keeps it.
        options={{ title: 'Approvisionnement' }}
      />
      <Tab.Screen
        name="Credits"
        component={CreditsScreen}
        options={{ title: 'Crédits' }}
      />
      {/* Every destination is a screen; the bar shows the four he chose (Paramètres → Barre du bas). */}
      <Tab.Screen name="StockTab" component={StockScreen} options={{ title: 'Stock' }} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  headerRight: { marginRight: 4 },
  wordmark: {
    backgroundColor: colors.text,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: radii.sm,
    transform: [{ rotate: '-2deg' }],
  },
  wordmarkText: { fontFamily: fonts.condensedHeavy, fontSize: 24, lineHeight: 30, letterSpacing: 1.5, color: colors.accent },
});
