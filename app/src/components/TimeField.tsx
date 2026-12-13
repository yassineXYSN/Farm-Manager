import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';
import { formatHeure } from '../utils/dates';
import { field } from './fieldStyles';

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
    <View style={field.group}>
      <Text style={field.label}>{label}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${formatHeure(heure, minute)}. Changer l'heure`}
        style={({ pressed }) => [field.box, pressed && field.pressed]}
      >
        <MaterialCommunityIcons name="clock-outline" size={22} color={colors.text} />
        <Text style={[field.value, styles.figures]}>{formatHeure(heure, minute)}</Text>
      </Pressable>
      {/* On Android, rendering the picker opens the clock dialog. */}
      {open ? (
        <DateTimePicker value={new Date(2000, 0, 1, heure, minute)} mode="time" is24Hour onChange={handleChange} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { fontVariant: ['tabular-nums'] },
});
