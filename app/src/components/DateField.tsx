import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';
import { formatDateFr, todayIso, yesterdayIso } from '../utils/dates';
import { Chip } from './Chip';
import { DatePickerDialog } from './DatePickerDialog';

interface Props {
  label: string;
  /** 'YYYY-MM-DD' */
  value: string;
  onChange: (isoDate: string) => void;
}

/** A day, with one-tap "Aujourd'hui" / "Hier" and a calendar for anything else. */
export function DateField({ label, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const today = todayIso();
  const yesterday = yesterdayIso();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${formatDateFr(value)}. Changer la date`}
        style={({ pressed }) => [styles.box, pressed && styles.pressed]}
      >
        <MaterialCommunityIcons name="calendar-month-outline" size={24} color={colors.primary} />
        <Text style={styles.value}>{formatDateFr(value)}</Text>
      </Pressable>
      <View style={styles.chips}>
        <Chip label="Aujourd'hui" selected={value === today} onPress={() => onChange(today)} />
        <Chip label="Hier" selected={value === yesterday} onPress={() => onChange(yesterday)} />
      </View>
      <DatePickerDialog visible={open} value={value} onPick={onChange} onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: minTouchSize,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  value: { fontSize: fontSize.body, color: colors.text, fontWeight: '600' },
  chips: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
});
