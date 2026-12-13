import type { NavigatorScreenParams } from '@react-navigation/native';

import type { SourceAppro } from '../db/approvisionnement';
import type { TypeVersement } from '../db/employes';
import type { SensStock } from '../db/stock';

// Route names are ASCII identifiers; the French labels shown to the user are
// set in each navigator's `options`.
export type TabParamList = {
  Accueil: undefined;
  Caisses: undefined;
  Ventes: undefined;
  Approvisionnement: undefined;
  Credits: undefined;
  /** Stock as a tab (the stack's `Stock` is the same screen opened from Accueil). */
  StockTab: undefined;
};

/** The three views of the Statistiques screen. */
export type VueStats = 'caisses' | 'ventes' | 'appro';

// Detail and form screens live on the root stack, above the tabs, so any
// screen can open them with a single navigate().
export type RootStackParamList = {
  Onglets: NavigatorScreenParams<TabParamList>;
  /** Opened on a view, and on a caisse or a site within it; nothing = the caisses. */
  Statistiques: { vue?: VueStats; caisseId?: number; siteId?: number } | undefined;
  Parametres: undefined;
  /** The global caisse's analysis: alimentation, reste, caisses à part, the partners' shares. */
  /** `caisseId`: the global caisse whose bilan it is (the first one when left out). */
  BilanGlobal: { caisseId?: number } | undefined;
  /** Paramètres → pick a backup, preview it, replace the phone's data with it. */
  Restauration: undefined;
  /** Paramètres → read his old Excel caisses into the app. */
  ImportExcel: undefined;
  /**
   * Quick add, opened by a home-screen widget (gestionferme://ajout/caisse?depuis=widget):
   * saving goes back to what he was doing.
   */
  AjoutCaisse: { depuis?: string } | undefined;
  AjoutVente: { depuis?: string } | undefined;
  AjoutAchat: { depuis?: string } | undefined;
  AjoutStock: { depuis?: string } | undefined;
  CaisseDetail: { caisseId: number };
  /** No caisseId = a new caisse. */
  CaisseForm: { caisseId?: number };
  /** No transactionId = a new entry. */
  TransactionForm: { caisseId: number; transactionId?: number };
  Rubriques: undefined;
  SiteDetail: { siteId: number };
  /** No siteId = a new site. */
  SiteForm: { siteId?: number };
  /** No venteId = a new sale. */
  VenteForm: { siteId: number; venteId?: number };
  /** No approId = a new purchase, on the side given by `source`. */
  ApproForm: { source: SourceAppro; approId?: number };
  /** Stock: products with what is left of each, from Accueil. */
  Stock: undefined;
  /** Stock → read his Excel movements sheet into the app. */
  ImportStock: undefined;
  /** Approvisionnement → read an approvisionnement Excel workbook into the app. */
  ImportAppro: undefined;
  ProduitDetail: { produitId: number };
  /** No produitId = a new product. */
  ProduitForm: { produitId?: number };
  /**
   * No mouvementId = a new movement, entrée or sortie as given; of that
   * product and at that site when given, else he types the product.
   */
  MouvementForm: { produitId?: number; mouvementId?: number; sens?: SensStock; siteId?: number } | undefined;
  /** Stock → move some of a product between two sites; opened on a product and/or its site. */
  TransfertForm: { produitId?: number; siteId?: number } | undefined;
  /** Personnel: employees with what each is owed, from Accueil. */
  Employes: undefined;
  /** The day's attendance, today unless a date is given; `depuis=widget` when the home-screen widget opened it. */
  Pointage: { date?: string; depuis?: string } | undefined;
  EmployeDetail: { employeId: number };
  /** No employeId = a new employee. */
  EmployeForm: { employeId?: number };
  /** No versementId = a new payment to that employee, salaire or avance as given. */
  VersementForm: { employeId: number; versementId?: number; type?: TypeVersement };
  CreditDetail: { creditId: number };
  /** A standalone credit; no creditId = a new one. */
  CreditForm: { creditId?: number };
  /** No paiementId = a new payment on that credit. */
  PaiementForm: { creditId: number; paiementId?: number };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
