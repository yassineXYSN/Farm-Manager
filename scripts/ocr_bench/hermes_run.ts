// Run by hermes_check.sh: the extraction rules on the built-in and Tunisian
// samples, printed one JSON line each, identically under Node and Hermes.
import { bonBenAmor, factureAgriSud, factureDeTravers, ticketAgil } from '../../app/src/utils/ocr/__fixtures__/tunisie';
import { documentFromMlKit, documentFromText } from '../../app/src/utils/ocr/document';
import { extractFields } from '../../app/src/utils/ocr/extractFields';
import { checkLectureFacture } from '../../app/src/utils/ocr/selfCheck';

declare const print: (line: string) => void;
const show = (value: unknown) => print(JSON.stringify(value));
const today = '2026-09-28';

show(checkLectureFacture());
for (const page of [factureAgriSud, ticketAgil, bonBenAmor, factureDeTravers]) {
  show(extractFields(documentFromMlKit([page]), { today, fournisseursConnus: ['Station Agil'] }));
}
show(extractFields(documentFromText(documentFromMlKit([factureAgriSud]).text), { today }));
show(extractFields(documentFromText('Date : 03/09/2 026\nTotal 1.25O,OOO\nLe 12 septembre 2026\nJun 26, 2021'), { today }));
