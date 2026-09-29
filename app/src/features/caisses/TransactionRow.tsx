import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import type { TransactionAvecSolde } from '../../db/transactions';
import { colors, fontSize, spacing } from '../../theme';
import { formatDateFr } from '../../utils/dates';

interface Props {
  item: TransactionAvecSolde;
  onPress: (item: TransactionAvecSolde) => void;
}

/** One line of the caisse, like a row of his sheet: date, désignation, rubrique, amount, solde. */
export const TransactionRow = memo(function TransactionRow({ item, onPress }: Props) {
  const entree = item.entreeMillimes > 0;
  return (
    <Pressable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.line}>
        <Text style={styles.date}>{formatDateFr(item.date)}</Text>
        <Text style={[styles.designation, !item.designation && styles.muted]} numberOfLines={1}>
          {item.designation || 'Sans désignation'}
        </Text>
        {item.approvisionnementId !== null ? (
          <MaterialCommunityIcons name="truck-delivery-outline" size={20} color={colors.textMuted} accessibilityLabel="Achat" />
        ) : null}
        {item.photoUri ? (
          <MaterialCommunityIcons name="camera-outline" size={20} color={colors.textMuted} accessibilityLabel="Photo jointe" />
        ) : null}
      </View>
      <View style={styles.line}>
        <Text style={[styles.rubrique, !item.rubriqueNom && styles.sansRubrique]} numberOfLines={1}>
          {item.rubriqueNom ?? 'Sans rubrique'}
          {item.approvisionnementId !== null ? ' · achat' : ''}
        </Text>
        {entree || item.depenseMillimes > 0 ? (
          <Amount
            millimes={entree ? item.entreeMillimes : item.depenseMillimes}
            kind={entree ? 'entree' : 'depense'}
            style={styles.amount}
          />
        ) : null}
      </View>
      <View style={styles.soldeLine}>
        <Text style={styles.soldeLabel}>Solde : </Text>
        <Amount millimes={item.soldeMillimes} kind="solde" style={styles.solde} />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: 2 },
  pressed: { backgroundColor: colors.surfacePressed },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  date: { fontSize: fontSize.label, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  designation: { flex: 1, fontSize: fontSize.body, color: colors.text },
  muted: { color: colors.textMuted, fontStyle: 'italic' },
  rubrique: { flex: 1, fontSize: fontSize.label, color: colors.textMuted },
  sansRubrique: { fontStyle: 'italic' },
  amount: { fontSize: fontSize.body },
  soldeLine: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'baseline' },
  soldeLabel: { fontSize: 13, color: colors.textMuted },
  solde: { fontSize: fontSize.label, fontWeight: '600' },
});
