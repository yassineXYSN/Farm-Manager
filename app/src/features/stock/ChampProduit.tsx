import { forwardRef, useState } from 'react';
import type { TextInput } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { Choix } from '../../components/formulaire';
import { TextPromptModal } from '../../components/TextPromptModal';
import { normalizeLabel } from '../../db/seed/rubriques';
import type { StockProduit } from '../../db/stock';
import { errorMessage } from '../../utils/errors';
import { useSaveProduit } from './queries';

export const UNITES = ['kg', 'l', 'g', 'sac', 'unité'];

interface Props {
  produits: StockProduit[];
  /** The products moved last, offered first before he types. */
  recents?: number[];
  produitId: number | null;
  onChoix: (produitId: number | null) => void;
  erreur?: string;
  autoFocus?: boolean;
  /** After a product is picked or created: usually the quantity. */
  onNext?: () => void;
  /** Offers « Créer le produit … » for a new name (not to move what does not exist yet). */
  creer?: boolean;
}

/**
 * The product of a stock movement, found by typing a few letters (accents
 * and case ignored); a name typed in full picks it too. « Créer » adds a new
 * product with its unit, on the spot. Remount it (key) to clear it.
 */
export const ChampProduit = forwardRef<TextInput, Props>(function ChampProduit(
  { produits, recents = [], produitId, onChoix, erreur, autoFocus, onNext, creer: creation = true },
  ref,
) {
  const [texte, setTexte] = useState(() => produits.find((p) => p.id === produitId)?.nom ?? '');
  const [nouveau, setNouveau] = useState<string | null>(null);
  const [unite, setUnite] = useState('');
  const [erreurCreation, setErreurCreation] = useState<string>();
  const creer = useSaveProduit();

  const parId = new Map(produits.map((p) => [p.id, p]));
  const enTete = recents.flatMap((id) => parId.get(id) ?? []);
  const noms = [...enTete, ...produits.filter((p) => !enTete.includes(p))].map((p) => p.nom);
  const trouver = (nom: string) => produits.find((p) => normalizeLabel(p.nom) === normalizeLabel(nom))?.id ?? null;

  return (
    <>
      <AutoCompleteField
        ref={ref}
        label="Produit"
        value={texte}
        onChangeText={(valeur) => {
          setTexte(valeur);
          onChoix(trouver(valeur));
        }}
        onPick={(nom) => {
          setTexte(nom);
          onChoix(trouver(nom));
        }}
        options={noms}
        recents={enTete.length > 0 ? enTete.map((p) => p.nom) : undefined}
        onCreate={
          creation
            ? (nom) => {
                setErreurCreation(undefined);
                setUnite('');
                setNouveau(nom);
              }
            : undefined
        }
        createLabel={(nom) => `Créer le produit « ${nom} »`}
        placeholder="Tapez quelques lettres : soufre…"
        autoCapitalize="none"
        error={erreur}
        autoFocus={autoFocus}
        onNext={onNext}
      />
      <TextPromptModal
        visible={nouveau !== null}
        title="Nouveau produit"
        label="Nom du produit"
        initialValue={nouveau ?? ''}
        confirmLabel="Créer"
        error={erreurCreation}
        busy={creer.isPending}
        onConfirm={async (nom) => {
          try {
            const id = await creer.mutateAsync({ input: { nom, unite } });
            setTexte(nom.trim());
            onChoix(id);
            setNouveau(null);
            onNext?.();
          } catch (e) {
            setErreurCreation(errorMessage(e));
          }
        }}
        onClose={() => setNouveau(null)}
      >
        <Choix label="Unité" options={UNITES.map((u) => ({ cle: u, libelle: u }))} valeur={unite} onChoix={setUnite} />
      </TextPromptModal>
    </>
  );
});
