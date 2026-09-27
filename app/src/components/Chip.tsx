import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fontSize, spacing } from '../theme';

interface Props {
  label: string;
  onPress: () => void;
  selected?: boolean;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
  accessibilityLabel?: string;
}

/** A pill-shaped button for quick choices and filters. */
export function Chip({ label, onPress, selected, icon, accessibilityLabel }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: Boolean(selected) }}
      hitSlop={4}
      style={({ pressed }) => [styles.chip, selected && styles.selected, pressed && styles.pressed]}
    >
      {icon && <MaterialCommunityIcons name={icon} size={20} color={selected ? colors.primary : colors.text} />}
      <Text style={[styles.label, selected && styles.selectedLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.selected },
  pressed: { backgroundColor: colors.surfacePressed },
  label: { fontSize: fontSize.label, color: colors.text },
  selectedLabel: { color: colors.primary, fontWeight: '700' },
});
