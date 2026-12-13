import { DomainError } from './errors';
import { createMouvement, getStockProduit } from './stock';
import type { Db } from './types';
import { assertIsoDate, optionalText } from './validate';

// A transfer moves some of a product from one site to another. It is not a
// new kind of record: it is a sortie at the first site and an entrée at the
// second, written together (both or neither), so the stock stays the sum of
// the movements and the product's total does not change. Each side's note
// says where it went or came from, so the product's history reads right.

export interface TransfertInput {
  produitId: number;
  siteSourceId: number;
  siteDestId: number;
  date: string;
  quantiteMilli: number;
  note?: string | null;
}

/** What is left of the product at the site, in thousandths; 0 when it has no movement there. */
export async function resteAuSite(db: Db, produitId: number, siteId: number): Promise<number> {
  const produit = await getStockProduit(db, produitId);
  return produit?.parSite.find((site) => site.siteId === siteId)?.milli ?? 0;
}

export async function transfererStock(db: Db, input: TransfertInput): Promise<void> {
  assertIsoDate(input.date);
  if (input.siteSourceId === input.siteDestId) {
    throw new DomainError('Choisissez deux sites différents.');
  }
  if (!Number.isSafeInteger(input.quantiteMilli) || input.quantiteMilli <= 0) {
    throw new Error(`quantiteMilli must be a whole, positive number of thousandths, got ${input.quantiteMilli}`);
  }
  await db.withTransactionAsync(async () => {
    const noms = await db.getAllAsync<{ id: number; nom: string }>('SELECT id, nom FROM sites_stock WHERE id IN (?, ?)', [
      input.siteSourceId,
      input.siteDestId,
    ]);
    const source = noms.find((site) => site.id === input.siteSourceId);
    const dest = noms.find((site) => site.id === input.siteDestId);
    if (!source || !dest) {
      throw new DomainError("Un de ces sites n'existe plus : choisissez-en un autre.");
    }
    const reste = await resteAuSite(db, input.produitId, source.id);
    if (input.quantiteMilli > reste) {
      throw new DomainError(`Il ne reste pas assez à « ${source.nom} » pour transférer cette quantité.`);
    }
    const note = optionalText(input.note);
    const avec = (texte: string) => (note ? `${texte} · ${note}` : texte);
    const commun = { produitId: input.produitId, date: input.date, quantiteMilli: input.quantiteMilli };
    await createMouvement(db, { ...commun, siteId: source.id, sens: 'sortie', note: avec(`Transfert vers ${dest.nom}`) });
    await createMouvement(db, { ...commun, siteId: dest.id, sens: 'entree', note: avec(`Transfert depuis ${source.nom}`) });
  });
}
