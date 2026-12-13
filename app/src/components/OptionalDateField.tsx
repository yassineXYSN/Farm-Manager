import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, spacing } from '../theme';
import { formatDateFr, todayIso } from '../utils/dates';
import { Chip } from './Chip';
import { DatePickerDialog } from './DatePickerDialog';
import { field } from './fieldStyles';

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
    <View style={field.group}>
      <Text style={field.label}>{label}</Text>
      {value ? (
        <View style={styles.row}>
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${label} : ${formatDateFr(value)}. Changer la date`}
            style={({ pressed }) => [field.box, styles.box, pressed && field.pressed]}
          >
            <MaterialCommunityIcons name="calendar-month-outline" size={22} color={colors.text} />
            <Text style={field.value}>{formatDateFr(value)}</Text>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  box: { flex: 1 },
});
