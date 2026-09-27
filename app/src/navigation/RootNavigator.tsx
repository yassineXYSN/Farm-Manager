import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ParametresScreen } from '../features/settings/ParametresScreen';
import { StatistiquesScreen } from '../features/stats/StatistiquesScreen';
import { fontSize } from '../theme';
import { TabNavigator } from './TabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: { fontSize: fontSize.title } }}>
      <Stack.Screen name="Onglets" component={TabNavigator} options={{ headerShown: false }} />
      <Stack.Screen name="Statistiques" component={StatistiquesScreen} />
      <Stack.Screen name="Parametres" component={ParametresScreen} options={{ title: 'Paramètres' }} />
    </Stack.Navigator>
  );
}
