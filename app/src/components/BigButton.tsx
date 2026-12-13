import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { colors, formSize, minTouchSize, radii, spacing, type } from '../theme';
import { PressableScale } from './PressableScale';

type Variant = 'primary' | 'secondary' | 'danger' | 'ink';

interface Props {
  label: string;
  onPress: () => void;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  disabled?: boolean;
  /** Shows a spinner in place of the icon while the action runs. */
  busy?: boolean;
  /**
   * primary = sack yellow, the one main action of a screen;
   * ink = a strong action that is not the main one;
   * secondary = outlined in ink; danger = outlined red (delete actions).
   */
  variant?: Variant;
  /** A form's footer and in-form buttons: 48 dp, the label may wrap on two lines. */
  compact?: boolean;
}

const looks: Record<Variant, { bg: string; pressed: string; fg: string; border?: string }> = {
  primary: { bg: colors.accent, pressed: colors.accentPressed, fg: colors.onAccent },
  ink: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.onPrimary },
  secondary: { bg: colors.surface, pressed: colors.surfacePressed, fg: colors.text, border: colors.text },
  danger: { bg: colors.surface, pressed: colors.dangerSoft, fg: colors.danger, border: colors.danger },
};

export function BigButton({ label, onPress, icon, disabled, busy, variant = 'primary', compact }: Props) {
  const look = looks[variant];
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        { backgroundColor: pressed ? look.pressed : look.bg },
        look.border ? { borderWidth: 2, borderColor: look.border } : null,
        disabled && styles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={look.fg} />
      ) : icon ? (
        <MaterialCommunityIcons name={icon} size={compact ? 20 : 22} color={look.fg} />
      ) : null}
      <Text style={[styles.label, compact && styles.compactLabel, { color: look.fg }]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: minTouchSize + 4,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
  },
  compact: { minHeight: formSize.field + 2, paddingHorizontal: spacing.md - 4, gap: spacing.xs + 2 },
  disabled: { opacity: 0.45 },
  label: { ...type.button, textAlign: 'center', flexShrink: 1 },
  compactLabel: { fontSize: 15, lineHeight: 19 },
});
