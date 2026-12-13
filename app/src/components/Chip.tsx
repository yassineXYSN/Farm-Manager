import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text } from 'react-native';

import { colors, radii, spacing, type } from '../theme';
import { PressableScale } from './PressableScale';

interface Props {
  label: string;
  onPress: () => void;
  selected?: boolean;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  accessibilityLabel?: string;
}

/** A pill for quick choices and filters; selected = printed in ink. */
export function Chip({ label, onPress, selected, icon, accessibilityLabel }: Props) {
  const fg = selected ? colors.onPrimary : colors.text;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: Boolean(selected) }}
      hitSlop={5}
      style={({ pressed }) => [styles.chip, selected ? styles.selected : pressed && styles.pressed]}
    >
      {icon && <MaterialCommunityIcons name={icon} size={16} color={fg} />}
      <Text style={[styles.label, { color: fg }]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    // 38 + 2 × 5 hit slop: 48 dp to touch.
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md - 4,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.outline,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primary },
  pressed: { backgroundColor: colors.surfacePressed },
  label: { ...type.label, fontSize: 14, lineHeight: 18 },
});
