import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, minTouchSize, radius, spacing } from '../theme';
import { formatHeure } from '../utils/dates';

interface Props {
  label: string;
  heure: number;
  minute: number;
  onChange: (heure: number, minute: number) => void;
}

/** A time of day, picked with the phone's clock dialog. */
export function TimeField({ label, heure, minute, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const handleChange = (event: DateTimePickerEvent, date?: Date) => {
    setOpen(false);
    if (event.type === 'set' && date) {
      onChange(date.getHours(), date.getMinutes());
    }
  };
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${formatHeure(heure, minute)}. Changer l'heure`}
        style={({ pressed }) => [styles.box, pressed && styles.pressed]}
      >
        <MaterialCommunityIcons name="clock-outline" size={24} color={colors.primary} />
        <Text style={styles.value}>{formatHeure(heure, minute)}</Text>
      </Pressable>
      {/* On Android, rendering the picker opens the clock dialog. */}
      {open ? (
        <DateTimePicker value={new Date(2000, 0, 1, heure, minute)} mode="time" is24Hour onChange={handleChange} />
      ) : null}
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
  value: { fontSize: fontSize.body, color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
