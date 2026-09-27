import { MaterialCommunityIcons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { Pressable } from 'react-native';

import { ApprovisionnementScreen } from '../features/approvisionnement/ApprovisionnementScreen';
import { AccueilScreen } from '../features/accueil/AccueilScreen';
import { CaissesScreen } from '../features/caisses/CaissesScreen';
import { CreditsScreen } from '../features/credits/CreditsScreen';
import { VentesScreen } from '../features/ventes/VentesScreen';
import { colors, fontSize, minTouchSize, spacing } from '../theme';
import type { TabParamList } from './types';

const Tab = createBottomTabNavigator<TabParamList>();

type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

const tabIcon =
  (name: IconName) =>
  ({ color, size }: { color: string; size: number }) => (
    <MaterialCommunityIcons name={name} color={color} size={size} />
  );

function SettingsButton() {
  const navigation = useNavigation();
  return (
    <Pressable
      onPress={() => navigation.navigate('Parametres')}
      accessibilityRole="button"
      accessibilityLabel="Paramètres"
      hitSlop={spacing.sm}
      style={{ minWidth: minTouchSize, alignItems: 'center' }}
    >
      <MaterialCommunityIcons name="cog-outline" size={26} color={colors.text} />
    </Pressable>
  );
}

export function TabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerRight: () => <SettingsButton />,
        headerTitleStyle: { fontSize: fontSize.title },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12 },
      }}
    >
      <Tab.Screen
        name="Accueil"
        component={AccueilScreen}
        options={{ title: 'Accueil', tabBarIcon: tabIcon('home-outline') }}
      />
      <Tab.Screen
        name="Caisses"
        component={CaissesScreen}
        options={{ title: 'Caisses', tabBarIcon: tabIcon('cash-register') }}
      />
      <Tab.Screen
        name="Ventes"
        component={VentesScreen}
        options={{ title: 'Ventes', tabBarIcon: tabIcon('fruit-grapes-outline') }}
      />
      <Tab.Screen
        name="Approvisionnement"
        component={ApprovisionnementScreen}
        // Full word does not fit under a tab icon on a phone; the header keeps it.
        options={{
          title: 'Approvisionnement',
          tabBarLabel: 'Appro.',
          tabBarIcon: tabIcon('truck-delivery-outline'),
        }}
      />
      <Tab.Screen
        name="Credits"
        component={CreditsScreen}
        options={{ title: 'Crédits', tabBarIcon: tabIcon('handshake-outline') }}
      />
    </Tab.Navigator>
  );
}
