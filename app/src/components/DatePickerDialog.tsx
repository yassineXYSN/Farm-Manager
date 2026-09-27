import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';

import { isoToLocalDate, todayIso } from '../utils/dates';

interface Props {
  /** The picker only exists while visible: on Android, rendering it opens the calendar dialog. */
  visible: boolean;
  /** 'YYYY-MM-DD' the calendar opens on. */
  value: string;
  onPick: (isoDate: string) => void;
  onClose: () => void;
  minimumDate?: string;
  maximumDate?: string;
}

export function DatePickerDialog({ visible, value, onPick, onClose, minimumDate, maximumDate }: Props) {
  if (!visible) {
    return null;
  }
  const handleChange = (event: DateTimePickerEvent, date?: Date) => {
    onClose();
    if (event.type === 'set' && date) {
      onPick(todayIso(date));
    }
  };
  return (
    <DateTimePicker
      value={isoToLocalDate(value)}
      mode="date"
      onChange={handleChange}
      minimumDate={minimumDate ? isoToLocalDate(minimumDate) : undefined}
      maximumDate={maximumDate ? isoToLocalDate(maximumDate) : undefined}
    />
  );
}
