import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';

type Variant = 'primary' | 'secondary' | 'danger';

interface Props {
  label: string;
  onPress: () => void;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  disabled?: boolean;
  /** primary = filled green; secondary = outlined green; danger = outlined red (delete actions). */
  variant?: Variant;
}

const foreground: Record<Variant, string> = {
  primary: colors.onPrimary,
  secondary: colors.primary,
  danger: colors.danger,
};

export function BigButton({ label, onPress, icon, disabled, variant = 'primary' }: Props) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        pressed && (variant === 'primary' ? styles.primaryPressed : styles.outlinedPressed),
        disabled && styles.disabled,
      ]}
    >
      {icon && <MaterialCommunityIcons name={icon} size={24} color={foreground[variant]} />}
      <Text style={[styles.label, { color: foreground[variant] }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: minTouchSize,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius,
  },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primary },
  danger: { backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.danger },
  primaryPressed: { backgroundColor: colors.primaryPressed },
  outlinedPressed: { backgroundColor: colors.surfacePressed },
  disabled: { opacity: 0.5 },
  label: { fontSize: fontSize.body, fontWeight: '600', textAlign: 'center' },
});
