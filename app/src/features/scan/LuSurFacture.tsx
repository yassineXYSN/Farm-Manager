import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { Chip } from '../../components/Chip';
import { colors, fontSize, spacing } from '../../theme';
import type { etatChamp } from './applyScan';

interface Props {
  etat: ReturnType<typeof etatChamp>;
  /** How the value reads for him ("2 702,750 DT", "12/09/2026"). */
  format?: (valeur: string) => string;
  onUse: (valeur: string) => void;
}

/**
 * Under a field of a scanned form: "Lu sur la facture" while it holds what
 * was read; once he typed something else, what was read, to take back in a tap.
 */
export function LuSurFacture({ etat, format = (valeur) => valeur, onUse }: Props) {
  if (!etat) {
    return null;
  }
  if (etat.lu) {
    return (
      <View style={styles.row}>
        <MaterialCommunityIcons name="eye-check-outline" size={18} color={colors.success} />
        <Text style={styles.lu}>Lu sur la facture</Text>
      </View>
    );
  }
  return (
    <View style={styles.row}>
      <Chip icon="text-recognition" label={`Lu sur la facture : ${format(etat.suggestion)}`} onPress={() => onUse(etat.suggestion)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  lu: { fontSize: fontSize.label, color: colors.success },
});
