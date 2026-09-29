import type { NavigatorScreenParams } from '@react-navigation/native';

import type { SourceAppro } from '../db/approvisionnement';

// Route names are ASCII identifiers; the French labels shown to the user are
// set in each navigator's `options`.
export type TabParamList = {
  Accueil: undefined;
  Caisses: undefined;
  Ventes: undefined;
  Approvisionnement: undefined;
  Credits: undefined;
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
