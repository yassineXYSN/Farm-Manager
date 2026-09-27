import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import type { VenteLigne } from '../../db/ventes';
import { colors, fontSize, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr } from '../../utils/dates';
import { statutCreditLabel } from '../credits/messages';

interface Props {
  item: VenteLigne;
  onPress: (id: number) => void;
}

/** One sale, like a row of his sheet: date, amount, credit, note, running total. */
export const VenteRow = memo(function VenteRow({ item, onPress }: Props) {
  const credit = item.montantCreditMillimes > 0;
  const paye = item.creditStatut === 'solde';
  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.line}>
        <Text style={styles.date}>{formatDateFr(item.date)}</Text>
        <Amount millimes={item.montantMillimes} kind="vente" style={styles.amount} />
      </View>
      {credit ? (
        <Text style={[styles.credit, paye && styles.creditPaye]} numberOfLines={2}>
          {item.clientNom} · dont {formatDinars(item.montantCreditMillimes)} à crédit
          {item.creditStatut ? ` — ${statutCreditLabel(item.creditStatut)}` : ''}
        </Text>
      ) : (
        <Text style={styles.comptant}>Comptant</Text>
      )}
      {item.note ? (
        <Text style={styles.note} numberOfLines={1}>
          {item.note}
        </Text>
      ) : null}
      <View style={styles.totalLine}>
        <Text style={styles.totalLabel}>Total : </Text>
        <Text style={styles.total}>{formatDinars(item.totalVentesCumuleMillimes)}</Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: 2 },
  pressed: { backgroundColor: colors.surfacePressed },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  date: { fontSize: fontSize.label, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  amount: { fontSize: fontSize.body },
  credit: { fontSize: fontSize.label, fontWeight: '600', color: colors.danger },
  creditPaye: { color: colors.textMuted, fontWeight: '400' },
  comptant: { fontSize: fontSize.label, color: colors.textMuted },
  note: { fontSize: fontSize.label, color: colors.textMuted, fontStyle: 'italic' },
  totalLine: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'baseline' },
  totalLabel: { fontSize: 13, color: colors.textMuted },
  total: { fontSize: fontSize.label, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
});
