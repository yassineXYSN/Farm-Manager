import { fireEvent, render, screen } from '@testing-library/react-native';
import { documentPresent } from '../../utils/photos';
import { PhotoField } from '../PhotoField';

jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('../../utils/photos', () => ({ documentPresent: jest.fn(), pickPhoto: jest.fn() }));
jest.mock('../../utils/pdf', () => ({ pagesDuPdf: jest.fn() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const present = documentPresent as jest.Mock;

it('shows the photo when its file is on the phone', async () => {
  present.mockReturnValue(true);
  await render(<PhotoField label="Photo" value="file:///docs/photos/1.jpg" onChange={jest.fn()} />);
  expect(screen.getByLabelText('Voir la photo en grand')).toBeTruthy();
  expect(screen.queryByText('Photo absente de ce téléphone')).toBeNull();
});

it('says a restored entry’s photo is not on this phone, and still lets it be removed', async () => {
  present.mockReturnValue(false);
  const onChange = jest.fn();
  await render(<PhotoField label="Photo" value="file:///autre-telephone/photos/1.jpg" onChange={onChange} />);
  expect(screen.getByText('Photo absente de ce téléphone')).toBeTruthy();
  expect(screen.queryByLabelText('Voir la photo en grand')).toBeNull();
  await fireEvent.press(screen.getByText('Retirer la photo'));
  expect(onChange).toHaveBeenCalledWith(null);
});

it('says the same of a PDF document', async () => {
  present.mockReturnValue(false);
  await render(<PhotoField label="Document" value="file:///autre-telephone/photos/2.pdf" onChange={jest.fn()} />);
  expect(screen.getByText('Document absent de ce téléphone')).toBeTruthy();
});
