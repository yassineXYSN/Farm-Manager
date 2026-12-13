import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radii, type } from '../theme';

interface Option<T extends string> {
  value: T;
  label: string;
  /** Fill color when selected; ink by default. */
  color?: string;
}

interface Props<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * Two or three mutually exclusive choices side by side, e.g. Dépense / Entrée.
 * The chosen one is filled and ticked, so it reads without the color.
 */
export function SegmentedSwitch<T extends string>({ options, value, onChange }: Props<T>) {
  return (
    <View style={styles.track} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        const color = option.color ?? colors.primary;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            // 40 + 2 × 4: 48 dp to touch.
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => [
              styles.segment,
              selected ? { backgroundColor: color } : pressed && styles.pressed,
            ]}
          >
            {selected ? <MaterialCommunityIcons name="check" size={16} color={colors.onPrimary} /> : null}
            <Text style={[styles.label, { color: selected ? colors.onPrimary : colors.text }]} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    gap: 3,
    padding: 2,
    borderRadius: radii.md + 2,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.outline,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: radii.md - 2,
    paddingHorizontal: 6,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  label: { ...type.button, fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, textAlign: 'center', flexShrink: 1 },
});
