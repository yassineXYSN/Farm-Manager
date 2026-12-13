import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { colors, type } from '../theme';
import { formatDinars } from '../utils/currency';

interface Props {
  millimes: number;
  /**
   * entree = "+1 500,000 DT" in green, depense = "−1 500,000 DT" in red,
   * solde = the signed balance, red only when negative,
   * vente = a sale's value, in green without a sign.
   */
  kind: 'entree' | 'depense' | 'solde' | 'vente';
  style?: StyleProp<TextStyle>;
}

/** Money in heavy condensed figures; the sign is always written, never left to color. */
export function Amount({ millimes, kind, style }: Props) {
  const text =
    kind === 'entree' ? `+${formatDinars(millimes)}` : kind === 'depense' ? `−${formatDinars(millimes)}` : formatDinars(millimes);
  const color =
    kind === 'entree' || kind === 'vente'
      ? colors.success
      : kind === 'depense' || millimes < 0
        ? colors.danger
        : colors.text;
  return <Text style={[styles.amount, { color }, style]}>{text}</Text>;
}

const styles = StyleSheet.create({
  amount: { ...type.amount },
});
