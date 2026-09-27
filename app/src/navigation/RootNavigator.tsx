import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { CaisseDetailScreen } from '../features/caisses/CaisseDetailScreen';
import { CaisseFormScreen } from '../features/caisses/CaisseFormScreen';
import { TransactionFormScreen } from '../features/caisses/TransactionFormScreen';
import { RubriquesScreen } from '../features/rubriques/RubriquesScreen';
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
      {/* The caisse's name replaces this title once loaded. */}
      <Stack.Screen name="CaisseDetail" component={CaisseDetailScreen} options={{ title: 'Caisse' }} />
      <Stack.Screen
        name="CaisseForm"
        component={CaisseFormScreen}
        options={({ route }) => ({ title: route.params.caisseId === undefined ? 'Nouvelle caisse' : 'Modifier la caisse' })}
      />
      <Stack.Screen
        name="TransactionForm"
        component={TransactionFormScreen}
        options={({ route }) => ({
          title: route.params.transactionId === undefined ? 'Nouvelle opération' : "Modifier l'opération",
        })}
      />
      <Stack.Screen name="Rubriques" component={RubriquesScreen} />
    </Stack.Navigator>
  );
}
