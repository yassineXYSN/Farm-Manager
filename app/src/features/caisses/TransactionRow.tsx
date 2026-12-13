import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { surfaces } from '../../components/ui';
import type { TransactionAvecSolde } from '../../db/transactions';
import { colors, fonts, spacing, type } from '../../theme';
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
      style={({ pressed }) => [surfaces.row, styles.row, pressed && surfaces.rowPressed]}
    >
      <View style={styles.left}>
        <View style={styles.meta}>
          <Text style={styles.date}>{formatDateFr(item.date)}</Text>
          {item.versementId !== null ? (
            <MaterialCommunityIcons name="account-cash-outline" size={17} color={colors.textMuted} accessibilityLabel="Paiement d'un employé" />
          ) : null}
          {item.photoUri ? (
            <MaterialCommunityIcons name="camera-outline" size={17} color={colors.textMuted} accessibilityLabel="Photo jointe" />
          ) : null}
        </View>
        <Text style={[styles.designation, !item.designation && styles.muted]} numberOfLines={1}>
          {item.designation || 'Sans désignation'}
        </Text>
        <Text style={[styles.rubrique, !item.rubriqueNom && styles.sansRubrique]} numberOfLines={1}>
          {item.rubriqueNom ?? 'Sans rubrique'}
          {item.versementId !== null ? ' · employé' : ''}
        </Text>
      </View>
      <View style={styles.right}>
        {entree || item.depenseMillimes > 0 ? (
          <Amount
            millimes={entree ? item.entreeMillimes : item.depenseMillimes}
            kind={entree ? 'entree' : 'depense'}
            style={styles.amount}
          />
        ) : null}
        <View style={styles.soldeLine}>
          <Text style={styles.soldeLabel}>Solde : </Text>
          <Amount millimes={item.soldeMillimes} kind="solde" style={styles.solde} />
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  left: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  date: { ...type.caption, fontFamily: fonts.semibold, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  designation: { ...type.bodyStrong },
  muted: { color: colors.textMuted, fontFamily: fonts.regular, fontStyle: 'italic' },
  rubrique: { ...type.muted },
  sansRubrique: { fontStyle: 'italic' },
  right: { alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 22, lineHeight: 26 },
  soldeLine: { flexDirection: 'row', alignItems: 'baseline' },
  soldeLabel: { ...type.caption },
  solde: { fontFamily: fonts.condensed, fontSize: 15, lineHeight: 18 },
});
