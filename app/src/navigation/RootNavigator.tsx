import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ApproFormScreen } from '../features/approvisionnement/ApproFormScreen';
import { CaisseDetailScreen } from '../features/caisses/CaisseDetailScreen';
import { CaisseFormScreen } from '../features/caisses/CaisseFormScreen';
import { TransactionFormScreen } from '../features/caisses/TransactionFormScreen';
import { CreditDetailScreen } from '../features/credits/CreditDetailScreen';
import { CreditFormScreen } from '../features/credits/CreditFormScreen';
import { PaiementFormScreen } from '../features/credits/PaiementFormScreen';
import { ImportExcelScreen } from '../features/import/ImportExcelScreen';
import { AjoutAchatScreen } from '../features/rapide/AjoutAchatScreen';
import { AjoutCaisseScreen } from '../features/rapide/AjoutCaisseScreen';
import { AjoutVenteScreen } from '../features/rapide/AjoutVenteScreen';
import { RubriquesScreen } from '../features/rubriques/RubriquesScreen';
import { RestaurationScreen } from '../features/sauvegarde/RestaurationScreen';
import { ParametresScreen } from '../features/settings/ParametresScreen';
import { SiteDetailScreen } from '../features/ventes/SiteDetailScreen';
import { SiteFormScreen } from '../features/ventes/SiteFormScreen';
import { VenteFormScreen } from '../features/ventes/VenteFormScreen';
import { fontSize } from '../theme';
import { TabNavigator } from './TabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleStyle: { fontSize: fontSize.title } }}>
      <Stack.Screen name="Onglets" component={TabNavigator} options={{ headerShown: false }} />
      {/*
        Loaded when first opened: the charts' native modules (react-native-svg,
        expo-linear-gradient) are then only needed there, so a phone whose dev
        client predates them still starts and shows everything else.
      */}
      <Stack.Screen
        name="Statistiques"
        getComponent={() => require('../features/stats/StatistiquesScreen').StatistiquesScreen}
      />
      <Stack.Screen name="Parametres" component={ParametresScreen} options={{ title: 'Paramètres' }} />
      <Stack.Screen name="Restauration" component={RestaurationScreen} options={{ title: 'Restaurer une sauvegarde' }} />
      <Stack.Screen name="ImportExcel" component={ImportExcelScreen} options={{ title: 'Importer depuis Excel' }} />
      {/* The home-screen widgets' quick-add screens (gestionferme://ajout/…, see App.tsx). */}
      <Stack.Screen name="AjoutCaisse" component={AjoutCaisseScreen} options={{ title: 'Ajouter à une caisse' }} />
      <Stack.Screen name="AjoutVente" component={AjoutVenteScreen} options={{ title: 'Nouvelle vente' }} />
      <Stack.Screen name="AjoutAchat" component={AjoutAchatScreen} options={{ title: 'Nouvel achat' }} />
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
      {/* The site's name replaces this title once loaded. */}
      <Stack.Screen name="SiteDetail" component={SiteDetailScreen} options={{ title: 'Site' }} />
      <Stack.Screen
        name="SiteForm"
        component={SiteFormScreen}
        options={({ route }) => ({ title: route.params.siteId === undefined ? 'Nouveau site' : 'Modifier le site' })}
      />
      <Stack.Screen
        name="VenteForm"
        component={VenteFormScreen}
        options={({ route }) => ({ title: route.params.venteId === undefined ? 'Nouvelle vente' : 'Modifier la vente' })}
      />
      <Stack.Screen
        name="ApproForm"
        component={ApproFormScreen}
        options={({ route }) => ({
          title: route.params.approId === undefined ? 'Nouvel approvisionnement' : "Modifier l'achat",
        })}
      />
      {/* The person's name replaces this title once loaded. */}
      <Stack.Screen name="CreditDetail" component={CreditDetailScreen} options={{ title: 'Crédit' }} />
      <Stack.Screen
        name="CreditForm"
        component={CreditFormScreen}
        options={({ route }) => ({ title: route.params.creditId === undefined ? 'Nouveau crédit' : 'Modifier le crédit' })}
      />
      <Stack.Screen
        name="PaiementForm"
        component={PaiementFormScreen}
        options={({ route }) => ({
          title: route.params.paiementId === undefined ? 'Nouveau paiement' : 'Modifier le paiement',
        })}
      />
    </Stack.Navigator>
  );
}
