import { StyleSheet } from 'react-native';

import { colors, fonts, fontSize, spacing } from '../../theme';

/** Shared by the three statistics views. */
export const statsStyles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, flexGrow: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bloc: { gap: 2 },
  label: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted },
  grand: { fontFamily: fonts.condensedHeavy, fontSize: 36, lineHeight: 40, color: colors.text },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  ligneLabel: { fontFamily: fonts.regular, flexShrink: 1, fontSize: fontSize.body, color: colors.textMuted },
  ligneValeur: { fontFamily: fonts.condensedBold, fontSize: 19, color: colors.text, fontVariant: ['tabular-nums'] },
  reste: { color: colors.danger },
});
