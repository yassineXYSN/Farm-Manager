import { StyleSheet } from 'react-native';

import { colors, fontSize, spacing } from '../../theme';

/** Shared by the three statistics views. */
export const statsStyles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.md, flexGrow: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bloc: { gap: 2 },
  label: { fontSize: fontSize.label, color: colors.textMuted },
  grand: { fontSize: fontSize.heading, fontWeight: '700', color: colors.text },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  ligneLabel: { flexShrink: 1, fontSize: fontSize.body, color: colors.textMuted },
  ligneValeur: { fontSize: fontSize.body, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  reste: { color: colors.danger },
});
