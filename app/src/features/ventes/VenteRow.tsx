import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { surfaces, Tag } from '../../components/ui';
import type { VenteLigne } from '../../db/ventes';
import { colors, fonts, spacing, type } from '../../theme';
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
      style={({ pressed }) => [surfaces.row, styles.row, pressed && surfaces.rowPressed]}
    >
      <View style={styles.left}>
        <Text style={styles.date}>{formatDateFr(item.date)}</Text>
        {credit ? (
          <Text style={[styles.credit, paye && styles.creditPaye]} numberOfLines={2}>
            {item.clientNom} · dont {formatDinars(item.montantCreditMillimes)} à crédit
            {item.creditStatut ? ` — ${statutCreditLabel(item.creditStatut)}` : ''}
          </Text>
        ) : (
          <Tag label="Comptant" icon="cash" />
        )}
        {item.note ? (
          <Text style={styles.note} numberOfLines={1}>
            {item.note}
          </Text>
        ) : null}
      </View>
      <View style={styles.right}>
        <Amount millimes={item.montantMillimes} kind="vente" style={styles.amount} />
        <View style={styles.totalLine}>
          <Text style={styles.totalLabel}>Total : </Text>
          <Text style={styles.total}>{formatDinars(item.totalVentesCumuleMillimes)}</Text>
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  left: { flex: 1, gap: 4 },
  date: { ...type.bodyStrong, fontVariant: ['tabular-nums'] },
  credit: { ...type.label, fontFamily: fonts.semibold, color: colors.warning },
  creditPaye: { color: colors.textMuted, fontFamily: fonts.regular },
  note: { ...type.muted, fontStyle: 'italic' },
  right: { alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 22, lineHeight: 26 },
  totalLine: { flexDirection: 'row', alignItems: 'baseline' },
  totalLabel: { ...type.caption },
  total: { fontFamily: fonts.condensed, fontSize: 15, lineHeight: 18, color: colors.text, fontVariant: ['tabular-nums'] },
});
