import type { SelfTestCheck } from '../../db/selfTest';
import { documentFromMlKit } from './document';
import { extractFields } from './extractFields';
import type { MlKitBlock } from './types';

// "Vérifier la base de données" also reads a built-in invoice, so the
// phone proves its own JavaScript engine (Hermes) gives the same fields as
// the tests (Node): the rules lean on regular expressions.

const line = (text: string, top: number, left: number, height = 24) => ({
  text,
  frame: { top, left, height, width: text.length * 13 },
});
const block = (...lines: ReturnType<typeof line>[]): MlKitBlock => ({ text: lines.map((l) => l.text).join('\n'), lines });

const FACTURE_TYPE = [
  block(line('STE AUTOTEST SARL', 100, 100, 50)),
  block(line('Tél : 71 234 567 - MF : 1234567/A/M/000', 170, 100)),
  block(line('FACTURE N° 2026/0001', 110, 1200, 36)),
  block(line('Tunis, le 1O/O9/2O26', 170, 1200)),
  block(line("Date d'échéance : 30/09/2026", 210, 1200)),
  block(line('Client : Ferme Autotest', 300, 1200, 30)),
  block(line('Réf. BL N° : 2026-77', 400, 100)),
  block(line('Total HT', 900, 1000), line('TVA 19 %', 940, 1000), line('Timbre fiscal', 980, 1000), line('Net à payer', 1020, 1000)),
  block(line('1 000,000', 902, 1500), line('190,000', 942, 1500), line('1,000', 982, 1500), line('1.191,OOO DT', 1022, 1500)),
];

const EXPECTED = { date: '2026-09-10', montant: 1_191_000, bl: '2026-77', fournisseur: 'STE AUTOTEST SARL' };

export function checkLectureFacture(): SelfTestCheck {
  const label = "Lecture d'une facture type";
  try {
    const champs = extractFields(documentFromMlKit([{ text: '', blocks: FACTURE_TYPE }]), { today: '2026-09-28' });
    const actual = {
      date: champs.date?.valeur,
      montant: champs.montantMillimes?.valeur,
      bl: champs.numBonLivraison?.valeur,
      fournisseur: champs.fournisseur?.valeur,
    };
    return JSON.stringify(actual) === JSON.stringify(EXPECTED)
      ? { label, ok: true }
      : { label, ok: false, detail: `${JSON.stringify(actual)} ≠ ${JSON.stringify(EXPECTED)}` };
  } catch (error) {
    return { label, ok: false, detail: String(error) };
  }
}
