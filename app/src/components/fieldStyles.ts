import { StyleSheet } from 'react-native';

import { colors, fonts, formSize, radii, spacing } from '../theme';

/** The look shared by every form field: label above, white box outlined in grey, compact (formSize). */
export const field = StyleSheet.create({
  group: { gap: spacing.xs },
  label: { fontFamily: fonts.semibold, fontSize: formSize.label, lineHeight: 18, color: colors.text },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: formSize.field,
    borderWidth: 1.5,
    borderColor: colors.outline,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md - 4,
  },
  focused: { borderColor: colors.text, borderWidth: 2 },
  error: { borderColor: colors.danger, borderWidth: 2 },
  pressed: { backgroundColor: colors.surfacePressed },
  value: { fontFamily: fonts.semibold, fontSize: formSize.input, lineHeight: 22, color: colors.text, flex: 1 },
  placeholder: { fontFamily: fonts.regular, fontSize: formSize.input, lineHeight: 22, flex: 1, color: colors.textMuted },
  /** Two fields on one line, e.g. quantité + unité. */
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  /** A short line of help under a field. */
  aide: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: colors.textMuted },
});
