import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';
import { formatDateFr, todayIso } from '../utils/dates';
import { Chip } from './Chip';
import { DatePickerDialog } from './DatePickerDialog';

interface Props {
  label: string;
  /** 'YYYY-MM-DD', or null for no date. */
  value: string | null;
  onChange: (isoDate: string | null) => void;
}

/** A day that may be left empty, e.g. a due date. */
export function OptionalDateField({ label, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {value ? (
        <View style={styles.row}>
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${label} : ${formatDateFr(value)}. Changer la date`}
            style={({ pressed }) => [styles.box, pressed && styles.pressed]}
          >
            <MaterialCommunityIcons name="calendar-month-outline" size={24} color={colors.primary} />
            <Text style={styles.value}>{formatDateFr(value)}</Text>
          </Pressable>
          <Chip icon="close" label="Retirer" onPress={() => onChange(null)} accessibilityLabel={`Retirer la date : ${label}`} />
        </View>
      ) : (
        <View style={styles.row}>
          <Chip icon="calendar-plus" label="Choisir une date" onPress={() => setOpen(true)} />
        </View>
      )}
      <DatePickerDialog visible={open} value={value ?? todayIso()} onPick={onChange} onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  box: {
    flex: 1,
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
});
