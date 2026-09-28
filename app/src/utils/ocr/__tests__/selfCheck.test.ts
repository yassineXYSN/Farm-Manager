import { checkLectureFacture } from '../selfCheck';

it('reads the built-in invoice as expected (the check the phone replays with its own engine)', () => {
  expect(checkLectureFacture()).toEqual({ label: "Lecture d'une facture type", ok: true });
});
