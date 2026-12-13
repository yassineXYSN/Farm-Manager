import { MaterialCommunityIcons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { surfaces, Tag } from '../../components/ui';
import type { Credit } from '../../db/credits';
import { colors, fonts, spacing, type } from '../../theme';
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

/** One credit: who, what is still owed, which way, what for, and when it is due — overdue flagged in red. */
export const CreditRow = memo(function CreditRow({ item, today, onPress }: Props) {
  const paye = item.statut === 'solde';
  const echeance = !paye && item.dateEcheance ? echeanceLabel(item.dateEcheance, today) : null;
  const retard = echeance?.retard ?? false;
  const origine = origineCredit(item);
  const client = item.type === 'client';
  const sideColor = client ? colors.success : colors.danger;
  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      style={({ pressed }) => [surfaces.row, styles.row, pressed && surfaces.rowPressed]}
    >
      <View style={[styles.avatar, { backgroundColor: paye ? colors.sunken : sideColor }]}>
        <MaterialCommunityIcons
          name={paye ? 'check' : client ? 'arrow-bottom-left' : 'arrow-top-right'}
          size={20}
          color={paye ? colors.textMuted : colors.onPrimary}
        />
      </View>
      <View style={[styles.content, paye && styles.paye]}>
        <View style={styles.line}>
          <Text style={styles.nom} numberOfLines={1}>
            {item.contrepartieNom}
          </Text>
          <Text style={[styles.reste, retard && styles.danger]}>
            {formatDinars(paye ? item.montantTotalMillimes : item.resteMillimes)}
          </Text>
        </View>
        <Text style={type.muted} numberOfLines={1}>
          <Text style={[styles.side, { color: sideColor }]}>{sideLabel(item.type)}</Text>
          {origine ? ` · ${origine}` : ''}
        </Text>
        {item.statut === 'partiel' ? (
          <Text style={type.muted}>
            Déjà payé {formatDinars(item.montantPayeMillimes)} sur {formatDinars(item.montantTotalMillimes)}
          </Text>
        ) : null}
        {paye ? <Text style={type.muted}>Payé</Text> : null}
        {echeance ? (
          <View style={styles.echeance}>
            <Tag
              tone={retard ? 'danger' : 'neutral'}
              icon={retard ? 'alert-circle' : 'calendar-clock'}
              label={echeance.text}
            />
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md - 4 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  content: { flex: 1, gap: 2 },
  paye: { opacity: 0.65 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  nom: { ...type.bodyStrong, fontFamily: fonts.bold, flex: 1 },
  reste: { ...type.amount, fontSize: 22, lineHeight: 26 },
  danger: { color: colors.danger },
  side: { fontFamily: fonts.semibold },
  echeance: { marginTop: 4 },
});
