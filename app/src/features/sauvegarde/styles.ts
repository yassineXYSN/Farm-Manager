import { StyleSheet } from 'react-native';

import { colors, fonts, radii, spacing, type } from '../../theme';

/** The Paramètres cards' look, shared by the backup cards and the restore screen. */
export const carte = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  title: { ...type.title },
  muted: { ...type.muted, lineHeight: 21 },
  text: { ...type.body },
  strong: { ...type.bodyStrong, fontFamily: fonts.bold },
  ok: { ...type.bodyStrong, fontFamily: fonts.bold, color: colors.success },
  danger: { ...type.bodyStrong, color: colors.danger },
  /** A red-edged box: what a restore does to his data. */
  warning: {
    borderColor: colors.danger,
    borderWidth: 2,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
    backgroundColor: colors.dangerSoft,
  },
});
