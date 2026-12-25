import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { fonts } from '../../theme';
import { AutoCompleteField } from '../AutoCompleteField';
import { FormScroll } from '../FormScroll';

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));

const FOURNISSEURS = ['Station Agil', 'Coopérative', 'Société Agil Énergie', 'Karim', 'Anis', 'Zitouna Agri'];

function Champ({ onNext, creatable = true }: { onNext?: () => void; creatable?: boolean }) {
  const [nom, setNom] = useState('');
  return (
    <FormScroll>
      <AutoCompleteField label="Fournisseur" value={nom} onChangeText={setNom} options={FOURNISSEURS} creatable={creatable} onNext={onNext} />
    </FormScroll>
  );
}

const champ = () => screen.getByLabelText('Fournisseur');
const proposes = () => FOURNISSEURS.filter((nom) => screen.queryByLabelText(nom) !== null);

it('offers the first names (the most recent) as soon as the field is focused, five at most', async () => {
  await render(<Champ />);
  expect(proposes()).toEqual([]);
  await fireEvent(champ(), 'focus');
  expect(proposes()).toEqual(['Station Agil', 'Coopérative', 'Société Agil Énergie', 'Karim', 'Anis']);
});

it('narrows to what he types, start of a word first, with the matched part in bold', async () => {
  await render(<Champ />);
  await fireEvent.changeText(champ(), 'AGI');
  expect(proposes()).toEqual(['Station Agil', 'Société Agil Énergie']);
  const gras = screen.getAllByText('Agi');
  expect(gras).toHaveLength(2);
  expect(StyleSheet.flatten(gras[0].props.style).fontFamily).toBe(fonts.bold);
});

it('fills the field with the name tapped, closes the list and moves on', async () => {
  const onNext = jest.fn();
  await render(<Champ onNext={onNext} />);
  await fireEvent.changeText(champ(), 'coop');
  await fireEvent.press(screen.getByText('Coopérative'));
  expect(champ().props.value).toBe('Coopérative');
  expect(proposes()).toEqual([]);
  expect(onNext).toHaveBeenCalledTimes(1);
});

it('offers « Créer » for a new name only, keeping what he typed', async () => {
  const onNext = jest.fn();
  await render(<Champ onNext={onNext} />);
  await fireEvent.changeText(champ(), 'station agil');
  expect(screen.queryByText(/^Créer/)).toBeNull();

  await fireEvent.changeText(champ(), 'Ben Salah ');
  await fireEvent.press(screen.getByText('Créer « Ben Salah »'));
  expect(champ().props.value).toBe('Ben Salah');
  expect(onNext).toHaveBeenCalledTimes(1);
});

it('has no « Créer » row on a field that only takes known names, and closes when he leaves it', async () => {
  await render(<Champ creatable={false} />);
  await fireEvent.changeText(champ(), 'Ben');
  expect(screen.queryByText(/^Créer/)).toBeNull();
  await fireEvent.changeText(champ(), 'ka');
  expect(proposes()).toEqual(['Karim']);
  await fireEvent(champ(), 'blur');
  expect(proposes()).toEqual([]);
});
