import { strFromU8, unzipSync } from 'fflate';

import { listCaisses } from '../../db/caisses';
import type { SelfTestCheck } from '../../db/selfTest';
import { listTransactions } from '../../db/transactions';
import type { Db } from '../../db/types';
import { millimesEnDecimal } from '../../utils/currency';
import { classeurCaisses, DISPOSITION } from './excelCaisses';

/**
 * The Excel export on the phone (Hermes, fflate): the first caisse of the
 * scratch database written to a workbook, unzipped again, and each Solde cell
 * compared with the app's running solde — formula chain and stored value.
 */
export async function checkExportExcel(db: Db): Promise<SelfTestCheck> {
  const label = "Export Excel d'une caisse";
  try {
    const [caisse] = await listCaisses(db);
    const operations = await listTransactions(db, caisse.id);
    const octets = await classeurCaisses(db, [caisse.id], { aujourdhui: '2026-09-28', cree: new Date() });
    const feuille = strFromU8(unzipSync(octets)['xl/worksheets/sheet1.xml']);
    const { colonneSolde: h, premiereLigne } = DISPOSITION;
    const lu = operations.map((_, index) => {
      const ligne = premiereLigne + index;
      const cellule = new RegExp(`<c r="${h}${ligne}"[^>]*><f>([^<]*)</f><v>([^<]*)</v></c>`).exec(feuille);
      return cellule ? [cellule[1], cellule[2]] : null;
    });
    const attendu = operations.map((operation, index) => {
      const ligne = premiereLigne + index;
      return [index === 0 ? `F${ligne}-G${ligne}` : `F${ligne}-G${ligne}+H${ligne - 1}`, millimesEnDecimal(operation.soldeMillimes)];
    });
    return operations.length > 0 && JSON.stringify(lu) === JSON.stringify(attendu)
      ? { label, ok: true }
      : { label, ok: false, detail: `${JSON.stringify(lu)} ≠ ${JSON.stringify(attendu)}` };
  } catch (error) {
    return { label, ok: false, detail: String(error) };
  }
}
