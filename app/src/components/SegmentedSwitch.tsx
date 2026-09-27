import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';

interface Option<T extends string> {
  value: T;
  label: string;
  /** Fill color when selected; the primary green by default. */
  color?: string;
}

interface Props<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Two or three mutually exclusive choices side by side, e.g. Dépense / Entrée. */
export function SegmentedSwitch<T extends string>({ options, value, onChange }: Props<T>) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        const color = option.color ?? colors.primary;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.segment, { borderColor: color }, selected && { backgroundColor: color }]}
          >
            <Text style={[styles.label, { color: selected ? colors.onPrimary : color }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  segment: {
    flex: 1,
    minHeight: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderRadius: radius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
  },
  label: { fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
});
