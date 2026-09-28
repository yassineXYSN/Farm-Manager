import type { MlKitBlock, MlKitPage } from '../types';

// Tunisian documents written the way ML Kit returns them: blocks of lines,
// each line with its box (pixels of the photo). Labels and their values are
// often separate blocks side by side, as ML Kit reads a two-column layout.

/** A line at `top`, `left`, `height` px; the width follows the text. */
export const ligne = (text: string, top: number, left = 100, height = 24) => ({
  text,
  frame: { top, left, height, width: Math.round(text.length * height * 0.55) },
});

export const bloc = (...lines: ReturnType<typeof ligne>[]): MlKitBlock => ({
  text: lines.map((line) => line.text).join('\n'),
  lines,
});

export const page = (...blocks: MlKitBlock[]): MlKitPage => ({
  text: blocks.map((block) => block.text).join('\n'),
  blocks,
});

/** A supplier's facture: HT, TVA 7 %, timbre, TTC and net à payer in two columns; it cites the BL. */
export const factureAgriSud = page(
  bloc(ligne('STE AGRI-SUD SARL', 120, 100, 56)),
  bloc(
    ligne('Route de Gabès Km 4, 3003 Sfax', 190),
    ligne('Tél : 74 234 567 - Fax : 74 234 568', 222),
    ligne('MF : 1234567/A/M/000', 254),
  ),
  bloc(ligne('FACTURE N° 2026/0158', 130, 1300, 40)),
  bloc(ligne('Sfax, le 12/09/2026', 190, 1300)),
  bloc(ligne('Client : Ferme Ben Salah', 380, 1200, 30), ligne('Route de Mahdia Km 12, Sfax', 415, 1200)),
  bloc(ligne('Réf BL : 4471 du 10/09/2026', 520)),
  bloc(ligne('Désignation Qté P.U. HT Montant HT', 600)),
  bloc(ligne('Engrais DAP 50 kg 20 95,000 1 900,000', 650), ligne('Ammonitre 33,5% 10 62,500 625,000', 690)),
  bloc(
    ligne('Total HT', 900, 1100, 28),
    ligne('TVA 7 %', 940, 1100, 28),
    ligne('Timbre fiscal', 980, 1100, 28),
    ligne('Total TTC', 1020, 1100, 28),
    ligne('Net à payer', 1060, 1100, 28),
  ),
  bloc(
    ligne('2 525,000', 902, 1600, 28),
    ligne('176,750', 942, 1600, 28),
    ligne('1,000', 982, 1600, 28),
    ligne('2 701,750', 1022, 1600, 28),
    ligne('2 702,750', 1062, 1600, 28),
  ),
  bloc(ligne('Arrêtée la présente facture à la somme de : deux mille sept cent deux dinars et 750 millimes', 1200)),
  bloc(ligne('RIB : 08 123 0001234567890 12 - BIAT Sfax', 2600)),
);

/** A thermal fuel receipt: the amount handed over and the change are bigger than nothing but are not the total. */
export const ticketAgil = page(
  bloc(ligne('AGIL', 40, 230, 60)),
  bloc(ligne('STATION AGIL EL MENZAH', 120, 90, 30), ligne('Rte de Bizerte Km 7 Ariana', 156), ligne('Tel 71 234 567', 186)),
  bloc(ligne('TICKET N° 004512', 240), ligne('Date: 20/09/2026 Heure: 10:45', 272)),
  bloc(ligne('GASOIL', 330), ligne('Qté : 50,00 L', 362), ligne('Prix : 2,205', 394), ligne('Montant : 110,250', 426)),
  bloc(ligne('TOTAL TND 110.250', 480, 60, 36)),
  bloc(ligne('ESPECES 120.000', 530), ligne('RENDU 9.750', 562)),
  bloc(ligne('MERCI DE VOTRE VISITE', 620)),
);

/** A bon de livraison from a printed carnet: its own number printed on the title's row. */
export const bonBenAmor = page(
  bloc(ligne('ETS BEN AMOR', 80, 100, 44)),
  bloc(
    ligne('Matériaux de construction - Quincaillerie', 140, 100, 22),
    ligne('Av. Habib Bourguiba 4100 Médenine', 168, 100, 22),
    ligne('Tél : 75 640 123', 196, 100, 22),
  ),
  bloc(ligne('BON DE LIVRAISON', 260, 100, 36)),
  bloc(ligne('N° 004471', 262, 1200, 30)),
  bloc(ligne('Date : 15/09/2026', 330)),
  bloc(ligne('Doit : Ferme Ben Salah', 380, 100, 26)),
  bloc(ligne('Qté Désignation P.U. Montant', 440)),
  bloc(ligne('10 Sacs ciment 12,500 125,000', 480), ligne('2 Fer 12 mm 28,000 56,000', 520)),
  bloc(ligne('Total 181,000', 600)),
  bloc(ligne('Signature client', 900)),
);

/** A photo taken at an angle: each value sits lower than its label, by 40 % of a line. */
export const factureDeTravers = page(
  bloc(ligne('HORTI PLUS', 100, 100, 50)),
  bloc(ligne('Total HT', 960, 1100, 30), ligne('NET A PAYER', 1000, 1100, 30)),
  bloc(ligne('1 244,118', 972, 1600, 30), ligne('1 480,500', 1012, 1600, 30)),
);
