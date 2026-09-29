import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '../../components/Chip';
import { PickerField } from '../../components/PickerField';
import { SelectModal } from '../../components/SelectModal';
import { trouverRubrique, RUBRIQUE_APPROVISIONNEMENT } from '../../db/rubriques';
import { colors, fontSize, spacing } from '../../theme';
import { useCaisses, useRubriques } from '../caisses/queries';

const AUTO = 'auto';

interface Props {
  caisseId: number | null;
  /** null = found from the product when saved. */
  rubriqueId: number | null;
  produit: string;
  onChange: (changes: { caisseId?: number | null; rubriqueId?: number | null }) => void;
  /** Bigger chips, for the quick-add screen. */
  grand?: boolean;
}

/**
 * De notre société: which caisse paid the purchase, where its value is
 * added as a dépense, and that dépense's rubrique. One chip per caisse (he
 * has a handful), "Aucune" to keep the purchase out of every caisse.
 */
export function CaisseAchatField({ caisseId, rubriqueId, produit, onChange, grand }: Props) {
  const caisses = useCaisses();
  const rubriques = useRubriques(caisseId ?? undefined);
  const [choixRubrique, setChoixRubrique] = useState(false);
  const liste = caisses.data ?? [];
  if (liste.length === 0) {
    return null;
  }

  const depenses = (rubriques.data ?? []).filter((rubrique) => rubrique.sens !== 'entree');
  const devinee = trouverRubrique(depenses, produit, { motEntier: true })?.nom ?? RUBRIQUE_APPROVISIONNEMENT;
  const choisie = depenses.find((rubrique) => rubrique.id === rubriqueId);
  const libelleRubrique = choisie ? choisie.nom : `Automatique : ${devinee}`;

  return (
    <View style={styles.group}>
      <Text style={[styles.label, grand && styles.grandLabel]}>Payé depuis la caisse</Text>
      <View style={styles.chips}>
        {liste.map((caisse) => (
          <Chip
            key={caisse.id}
            icon="cash-register"
            label={caisse.nom}
            selected={caisse.id === caisseId}
            onPress={() => onChange({ caisseId: caisse.id, rubriqueId: null })}
          />
        ))}
        <Chip label="Aucune" selected={caisseId === null} onPress={() => onChange({ caisseId: null, rubriqueId: null })} />
      </View>
      {caisseId !== null ? (
        <>
          <Text style={styles.aide}>La valeur de l'achat sera ajoutée comme dépense dans cette caisse.</Text>
          <PickerField
            label="Rubrique de la dépense"
            value={libelleRubrique}
            empty={!choisie}
            onPress={() => setChoixRubrique(true)}
          />
          <SelectModal
            visible={choixRubrique}
            title="Rubrique de la dépense"
            options={[
              { key: AUTO, label: `Automatique : ${devinee}` },
              ...depenses.map((rubrique) => ({ key: String(rubrique.id), label: rubrique.nom })),
            ]}
            selectedKey={rubriqueId === null ? AUTO : String(rubriqueId)}
            onSelect={(key) => {
              onChange({ rubriqueId: key === AUTO ? null : Number(key) });
              setChoixRubrique(false);
            }}
            onClose={() => setChoixRubrique(false)}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  grandLabel: { fontSize: fontSize.body },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  aide: { fontSize: fontSize.label, color: colors.textMuted },
});
