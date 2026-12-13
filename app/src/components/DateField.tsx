import { useState } from 'react';

import { formatDateFr, todayIso, yesterdayIso } from '../utils/dates';
import { DatePickerDialog } from './DatePickerDialog';
import { Choix } from './formulaire';

interface Props {
  label: string;
  /** 'YYYY-MM-DD' */
  value: string;
  onChange: (isoDate: string) => void;
  /** 'YYYY-MM-DD': no later day in the calendar (an entry already made). */
  maximumDate?: string;
}

type Jour = 'aujourdhui' | 'hier' | 'autre';

/** A day in one tap: Aujourd'hui (the usual), Hier, or another day from the calendar. */
export function DateField({ label, value, onChange, maximumDate }: Props) {
  const [open, setOpen] = useState(false);
  const today = todayIso();
  const yesterday = yesterdayIso();
  const jour: Jour = value === today ? 'aujourdhui' : value === yesterday ? 'hier' : 'autre';
  return (
    <>
      <Choix<Jour>
        label={label}
        options={[
          { cle: 'aujourdhui', libelle: "Aujourd'hui" },
          { cle: 'hier', libelle: 'Hier' },
          { cle: 'autre', libelle: jour === 'autre' ? formatDateFr(value) : 'Autre date…', icone: 'calendar-month-outline' },
        ]}
        valeur={jour}
        onChoix={(cle) => (cle === 'aujourdhui' ? onChange(today) : cle === 'hier' ? onChange(yesterday) : setOpen(true))}
      />
      <DatePickerDialog visible={open} value={value} maximumDate={maximumDate} onPick={onChange} onClose={() => setOpen(false)} />
    </>
  );
}
