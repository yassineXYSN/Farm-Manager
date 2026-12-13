import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { ImportApproScreen } from '../features/approvisionnement/ImportApproScreen';
import { ApproFormScreen } from '../features/approvisionnement/ApproFormScreen';
import { BilanGlobalScreen } from '../features/caisses/BilanGlobalScreen';
import { CaisseDetailScreen } from '../features/caisses/CaisseDetailScreen';
import { CaisseFormScreen } from '../features/caisses/CaisseFormScreen';
import { TransactionFormScreen } from '../features/caisses/TransactionFormScreen';
import { CreditDetailScreen } from '../features/credits/CreditDetailScreen';
import { CreditFormScreen } from '../features/credits/CreditFormScreen';
import { PaiementFormScreen } from '../features/credits/PaiementFormScreen';
import { EmployeDetailScreen } from '../features/employes/EmployeDetailScreen';
import { EmployeFormScreen } from '../features/employes/EmployeFormScreen';
import { EmployesScreen } from '../features/employes/EmployesScreen';
import { PointageScreen } from '../features/employes/PointageScreen';
import { VersementFormScreen } from '../features/employes/VersementFormScreen';
import { ImportExcelScreen } from '../features/import/ImportExcelScreen';
import { AjoutAchatScreen } from '../features/rapide/AjoutAchatScreen';
import { AjoutCaisseScreen } from '../features/rapide/AjoutCaisseScreen';
import { AjoutStockScreen } from '../features/rapide/AjoutStockScreen';
import { AjoutVenteScreen } from '../features/rapide/AjoutVenteScreen';
import { RubriquesScreen } from '../features/rubriques/RubriquesScreen';
import { RestaurationScreen } from '../features/sauvegarde/RestaurationScreen';
import { ParametresScreen } from '../features/settings/ParametresScreen';
import { ImportStockScreen } from '../features/stock/ImportStockScreen';
import { MouvementFormScreen } from '../features/stock/MouvementFormScreen';
import { TransfertFormScreen } from '../features/stock/TransfertFormScreen';
import { ProduitDetailScreen } from '../features/stock/ProduitDetailScreen';
import { ProduitFormScreen } from '../features/stock/ProduitFormScreen';
import { StockScreen } from '../features/stock/StockScreen';
import { SiteDetailScreen } from '../features/ventes/SiteDetailScreen';
import { SiteFormScreen } from '../features/ventes/SiteFormScreen';
import { VenteFormScreen } from '../features/ventes/VenteFormScreen';
import { colors } from '../theme';
import { headerOptions } from './headerOptions';
import { TabNavigator } from './TabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        ...headerOptions,
        headerTitleStyle: { ...headerOptions.headerTitleStyle, fontSize: 23 },
        contentStyle: { backgroundColor: colors.background },
        animation: 'slide_from_right',
      }}
    >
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
      <Stack.Screen name="AjoutStock" component={AjoutStockScreen} options={{ title: 'Mouvement de stock' }} />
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
      <Stack.Screen name="Stock" component={StockScreen} />
      <Stack.Screen name="ImportAppro" component={ImportApproScreen} options={{ title: 'Importer les achats' }} />
      <Stack.Screen name="ImportStock" component={ImportStockScreen} options={{ title: 'Importer le stock' }} />
      {/* The product's name replaces this title once loaded. */}
      <Stack.Screen name="ProduitDetail" component={ProduitDetailScreen} options={{ title: 'Produit' }} />
      <Stack.Screen
        name="ProduitForm"
        component={ProduitFormScreen}
        options={({ route }) => ({ title: route.params.produitId === undefined ? 'Nouveau produit' : 'Modifier le produit' })}
      />
      <Stack.Screen
        name="MouvementForm"
        component={MouvementFormScreen}
        options={({ route }) => ({ title: route.params?.mouvementId === undefined ? 'Entrée ou sortie de stock' : 'Modifier le mouvement' })}
      />
      <Stack.Screen name="TransfertForm" component={TransfertFormScreen} options={{ title: 'Transférer entre sites' }} />
      <Stack.Screen name="BilanGlobal" component={BilanGlobalScreen} options={{ title: 'Bilan' }} />
      <Stack.Screen name="Employes" component={EmployesScreen} options={{ title: 'Employés' }} />
      <Stack.Screen name="Pointage" component={PointageScreen} options={{ title: 'Pointage' }} />
      {/* The employee's name replaces this title once loaded. */}
      <Stack.Screen name="EmployeDetail" component={EmployeDetailScreen} options={{ title: 'Employé' }} />
      <Stack.Screen
        name="EmployeForm"
        component={EmployeFormScreen}
        options={({ route }) => ({ title: route.params.employeId === undefined ? 'Nouvel employé' : "Modifier l'employé" })}
      />
      <Stack.Screen
        name="VersementForm"
        component={VersementFormScreen}
        options={({ route }) => ({ title: route.params.versementId === undefined ? 'Nouveau paiement' : 'Modifier le paiement' })}
      />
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
