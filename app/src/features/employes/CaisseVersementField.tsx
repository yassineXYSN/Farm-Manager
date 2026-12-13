import { Text, View } from 'react-native';

import { field } from '../../components/fieldStyles';
import { Choix } from '../../components/formulaire';
import { RUBRIQUE_SALAIRES } from '../../db/rubriques';
import { useCaisses } from '../caisses/queries';

interface Props {
  caisseId: number | null;
  onChange: (caisseId: number | null) => void;
}

const AUCUNE = -1;

/**
 * Which caisse paid the employee, where the payment is also written as a
 * dépense (rubrique Manœuvre). One choice per caisse (he has a handful),
 * "Aucune" to keep the payment out of every caisse.
 */
export function CaisseVersementField({ caisseId, onChange }: Props) {
  const caisses = useCaisses();
  const liste = caisses.data ?? [];
  if (liste.length === 0) {
    return null;
  }
  return (
    <View style={field.group}>
      <Choix
        label="Payé depuis la caisse"
        options={[
          ...liste.map((caisse) => ({ cle: caisse.id, libelle: caisse.nom, icone: 'cash-register' as const })),
          { cle: AUCUNE, libelle: 'Aucune' },
        ]}
        valeur={caisseId ?? AUCUNE}
        onChoix={(id) => onChange(id === AUCUNE ? null : id)}
      />
      {caisseId !== null ? (
        <Text style={field.aide}>Le montant sera aussi ajouté comme dépense dans cette caisse, rubrique {RUBRIQUE_SALAIRES}.</Text>
      ) : null}
    </View>
  );
}
