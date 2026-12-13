import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { EmptyState } from '../../components/EmptyState';
import { Loading } from '../../components/Loading';
import type { RootStackParamList } from '../../navigation/types';
import { todayIso } from '../../utils/dates';
import { FormulaireMouvement } from '../stock/FormulaireMouvement';
import { emptyMouvementForm } from '../stock/mouvementForm';
import { useProduitsRecents, useSitesStock, useStock } from '../stock/queries';
import { useDerniersChoix } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'AjoutStock'>;

/** Widget "+ Stock": an entrée or a sortie of one product at a site, in a few taps. */
export function AjoutStockScreen({ navigation, route }: Props) {
  const stock = useStock();
  const sites = useSitesStock();
  const recents = useProduitsRecents();
  const derniers = useDerniersChoix();
  const depuisWidget = route.params?.depuis === 'widget';

  if (stock.isPending || sites.isPending || recents.isPending || derniers.isPending) {
    return <Loading />;
  }
  const produits = stock.data ?? [];
  if (produits.length === 0) {
    return (
      <EmptyState
        icon="warehouse"
        title="Aucun produit"
        message="Créez d'abord un produit, par exemple Soufre ou Nitrate de calcium. Ou reprenez votre fichier Excel de mouvements."
        action={{ label: 'Créer un produit', onPress: () => navigation.replace('ProduitForm', {}) }}
      />
    );
  }
  const liste = sites.data ?? [];
  const dernier = liste.find((site) => site.id === derniers.data?.siteStockId);
  const site = (dernier ?? (liste.length === 1 ? liste[0] : undefined))?.id ?? null;
  return (
    <FormulaireMouvement
      produits={produits}
      recents={recents.data ?? []}
      sites={liste}
      initial={{ produitId: null, mouvement: emptyMouvementForm('entree', site, todayIso()) }}
      original={null}
      depuisWidget={depuisWidget}
    />
  );
}
