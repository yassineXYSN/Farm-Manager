import type { NavigatorScreenParams } from '@react-navigation/native';

// Route names are ASCII identifiers; the French labels shown to the user are
// set in each navigator's `options`.
export type TabParamList = {
  Accueil: undefined;
  Caisses: undefined;
  Ventes: undefined;
  Approvisionnement: undefined;
  Credits: undefined;
};

export type RootStackParamList = {
  Onglets: NavigatorScreenParams<TabParamList>;
  Statistiques: undefined;
  Parametres: undefined;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
