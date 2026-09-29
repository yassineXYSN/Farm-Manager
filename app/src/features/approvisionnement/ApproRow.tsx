import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ApprovisionnementLigne } from '../../db/approvisionnement';
import { colors, fontSize, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr } from '../../utils/dates';
import { statutCreditLabel } from '../credits/messages';
import { formatQuantite } from './approForm';

interface Props {
  item: ApprovisionnementLigne;
  onPress: (id: number) => void;
}

/** One purchase: what, how much, from whom, the bon de livraison, and what is still owed. */
export const ApproRow = memo(function ApproRow({ item, onPress }: Props) {
  const credit = item.montantCreditMillimes > 0;
  const paye = item.creditStatut === 'solde';
  const quantite = item.quantite === null ? '' : ` · ${formatQuantite(item.quantite)}${item.unite ? ` ${item.unite}` : ''}`;
  const origine = [item.fournisseurNom, item.numBonLivraison ? `BL n° ${item.numBonLivraison}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.line}>
        <Text style={styles.date}>{formatDateFr(item.date)}</Text>
        {item.photoUri ? (
          <MaterialCommunityIcons name="camera-outline" size={20} color={colors.textMuted} accessibilityLabel="Photo jointe" />
        ) : null}
        <Text style={styles.valeur}>{formatDinars(item.valeurMillimes)}</Text>
      </View>
      <Text style={styles.produit} numberOfLines={1}>
        {item.produit}
        {quantite}
      </Text>
      {origine ? (
        <Text style={styles.muted} numberOfLines={1}>
          {origine}
        </Text>
      ) : null}
      {item.caisseNom ? (
        <Text style={styles.muted} numberOfLines={1}>
          Dépense dans la caisse « {item.caisseNom} »
        </Text>
      ) : null}
      {credit ? (
        <Text style={[styles.credit, paye && styles.creditPaye]}>
          dont {formatDinars(item.montantCreditMillimes)} à crédit
          {item.creditStatut ? ` — ${statutCreditLabel(item.creditStatut)}` : ''}
        </Text>
      ) : (
        <Text style={styles.muted}>Comptant</Text>
      )}
      {item.note ? (
        <Text style={styles.note} numberOfLines={1}>
          {item.note}
        </Text>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: 2 },
  pressed: { backgroundColor: colors.surfacePressed },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  date: { fontSize: fontSize.label, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  valeur: {
    flex: 1,
    textAlign: 'right',
    fontSize: fontSize.body,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  produit: { fontSize: fontSize.body, color: colors.text },
  muted: { fontSize: fontSize.label, color: colors.textMuted },
  credit: { fontSize: fontSize.label, fontWeight: '600', color: colors.danger },
  creditPaye: { color: colors.textMuted, fontWeight: '400' },
  note: { fontSize: fontSize.label, color: colors.textMuted, fontStyle: 'italic' },
});
