import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Credit } from '../../db/credits';
import { colors, fontSize, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { sideLabel } from './creditForm';
import { echeanceLabel } from './echeance';
import { origineCredit } from './messages';

interface Props {
  item: Credit;
  /** 'YYYY-MM-DD', to tell what is overdue. */
  today: string;
  onPress: (id: number) => void;
}

/** One credit: who, what is still owed, which way, what for, and when it is due — overdue in red. */
export const CreditRow = memo(function CreditRow({ item, today, onPress }: Props) {
  const paye = item.statut === 'solde';
  const echeance = !paye && item.dateEcheance ? echeanceLabel(item.dateEcheance, today) : null;
  const retard = echeance?.retard ?? false;
  const origine = origineCredit(item);
  const sideColor = item.type === 'client' ? colors.success : colors.danger;
  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {retard ? <View style={styles.flag} /> : null}
      <View style={[styles.content, paye && styles.paye]}>
        <View style={styles.line}>
          <Text style={styles.nom} numberOfLines={1}>
            {item.contrepartieNom}
          </Text>
          <Text style={[styles.reste, retard && styles.danger]}>
            {formatDinars(paye ? item.montantTotalMillimes : item.resteMillimes)}
          </Text>
        </View>
        <Text style={styles.muted} numberOfLines={1}>
          <Text style={[styles.side, { color: sideColor }]}>{sideLabel(item.type)}</Text>
          {origine ? ` · ${origine}` : ''}
        </Text>
        {item.statut === 'partiel' ? (
          <Text style={styles.muted}>
            Déjà payé {formatDinars(item.montantPayeMillimes)} sur {formatDinars(item.montantTotalMillimes)}
          </Text>
        ) : null}
        {paye ? <Text style={styles.muted}>Payé</Text> : null}
        {echeance ? (
          <View style={styles.echeance}>
            <MaterialCommunityIcons
              name={retard ? 'alert-circle' : 'calendar-clock'}
              size={20}
              color={retard ? colors.danger : colors.textMuted}
            />
            <Text style={[styles.echeanceText, retard && styles.retard]}>{echeance.text}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { backgroundColor: colors.surface, flexDirection: 'row' },
  pressed: { backgroundColor: colors.surfacePressed },
  flag: { width: 6, backgroundColor: colors.danger },
  content: { flex: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: 2 },
  paye: { opacity: 0.6 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  nom: { flex: 1, fontSize: fontSize.body, fontWeight: '700', color: colors.text },
  reste: { fontSize: fontSize.body, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  danger: { color: colors.danger },
  side: { fontWeight: '600' },
  muted: { fontSize: fontSize.label, color: colors.textMuted },
  echeance: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  echeanceText: { fontSize: fontSize.label, color: colors.textMuted },
  retard: { color: colors.danger, fontWeight: '700' },
});
