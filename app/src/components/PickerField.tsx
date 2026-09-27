import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';

interface Props {
  label: string;
  value: string;
  /** Shown muted, e.g. "Aucune rubrique". */
  empty?: boolean;
  onPress: () => void;
}

/** Looks like a text field, opens a picker. */
export function PickerField({ label, value, empty, onPress }: Props) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${value}. Changer`}
        style={({ pressed }) => [styles.box, pressed && styles.pressed]}
      >
        <Text style={[styles.value, empty && styles.empty]} numberOfLines={1}>
          {value}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={24} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchSize,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  value: { flex: 1, fontSize: fontSize.body, color: colors.text },
  empty: { color: colors.textMuted },
});
