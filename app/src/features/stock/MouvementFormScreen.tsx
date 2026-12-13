import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef } from 'react';

import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import type { Mouvement } from '../../db/stock';
import type { RootStackParamList } from '../../navigation/types';
import { todayIso } from '../../utils/dates';
import { useDerniersChoix } from '../rapide/queries';
import { FormulaireMouvement } from './FormulaireMouvement';
import { emptyMouvementForm, fromMouvement } from './mouvementForm';
import { useMouvement, useMouvements, useProduitsRecents, useSitesStock, useStock } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'MouvementForm'>;

/**
 * Stock → an entrée or a sortie. Opened from the Stock screen he types the
 * product; from a product, it is already filled in.
 */
export function MouvementFormScreen({ navigation, route }: Props) {
  const { produitId, mouvementId, sens, siteId } = route.params ?? {};
  const editing = mouvementId !== undefined;
  const stock = useStock();
  const sites = useSitesStock();
  const recents = useProduitsRecents();
  const derniers = useDerniersChoix();
  const existant = useMouvement(mouvementId);
  // The product's own last site comes first.
  const mouvements = useMouvements(produitId ?? 0);
  // Once loaded, keep the movement even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<Mouvement | null>(null);
  if (existant.data) {
    loaded.current = existant.data;
  }

  if (stock.isPending || sites.isPending || recents.isPending || derniers.isPending || mouvements.isPending || (editing && existant.isPending)) {
    return <Loading />;
  }
  const produits = stock.data ?? [];
  const produitInconnu = produitId !== undefined && !produits.some((p) => p.id === produitId);
  if (produitInconnu || (editing && !loaded.current)) {
    return (
      <RecordUnavailable
        missingTitle={produitInconnu ? "Ce produit n'existe plus" : "Ce mouvement n'existe plus"}
        missingMessage="Il a été supprimé."
        error={stock.error ?? existant.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const original = loaded.current;
  const liste = sites.data ?? [];
  const connu = (id: number | null | undefined) => (liste.some((site) => site.id === id) ? (id as number) : null);
  // A new movement starts at the site asked for, the product's last one, the last one used, or the only one.
  const site =
    connu(siteId) ?? connu(mouvements.data?.[0]?.siteId) ?? connu(derniers.data?.siteStockId) ?? (liste.length === 1 ? liste[0].id : null);
  const initial = original
    ? { produitId: original.produitId, mouvement: fromMouvement(original) }
    : { produitId: produitId ?? null, mouvement: emptyMouvementForm(sens ?? 'entree', site, todayIso()) };
  return (
    <FormulaireMouvement
      produits={produits}
      recents={recents.data ?? []}
      sites={liste}
      initial={initial}
      original={original}
      depuisWidget={false}
    />
  );
}
