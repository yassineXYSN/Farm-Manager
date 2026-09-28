import { StyleSheet } from 'react-native';

import { colors, fontSize, radius, spacing } from '../../theme';

/** The Paramètres cards' look, shared by the backup cards and the restore screen. */
export const carte = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.md,
  },
  title: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  muted: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
  text: { fontSize: fontSize.body, color: colors.text, lineHeight: 24 },
  strong: { fontSize: fontSize.body, fontWeight: '700', color: colors.text },
  ok: { fontSize: fontSize.body, fontWeight: '700', color: colors.success, lineHeight: 24 },
  danger: { fontSize: fontSize.body, fontWeight: '600', color: colors.danger, lineHeight: 24 },
  /** A red-edged box: what a restore does to his data. */
  warning: {
    borderColor: colors.danger,
    borderWidth: 2,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.xs,
    backgroundColor: colors.surface,
  },
});
