import { openDatabaseAsync } from 'expo-sqlite';
import type { WidgetInfo } from 'react-native-android-widget';

import { createMigratedTestDb } from '../../test-utils/createMigratedTestDb';
import { createTestDb } from '../../test-utils/createTestDb';
import type { ChiffresFerme } from '../../db/widgetStats';
import { dessinerStats } from '../dessinerStats';
import { largeurFigure, miseEnPage, montantCourt } from '../mesuresStats';
import { accessibilite, LIEN_STATS, WidgetStats } from '../WidgetStats';
import { widgetTaskHandler } from '../widgetTaskHandler';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));

// The library's own conversion of a widget's JSX into the tree the phone draws: the same call
// registerWidgetTaskHandler / requestWidgetUpdate make, so a layout the phone would refuse fails here.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildWidgetTree } = require('react-native-android-widget/lib/commonjs/api/build-widget-tree') as {
  buildWidgetTree: (jsx: React.JSX.Element) => Noeud;
};

interface Noeud {
  type: string;
  props: { text?: string; clickAction?: string; clickActionData?: { uri: string }; accessibilityLabel?: string };
  children?: Noeud[];
}

const textes = (noeud: Noeud): string[] => [
  ...(noeud.type === 'TextWidget' && noeud.props.text !== undefined ? [noeud.props.text] : []),
  ...(noeud.children ?? []).flatMap(textes),
];

const NBSP = '\u00a0';
const DT = 1000;

const chiffres: ChiffresFerme = {
  totalCaissesMillimes: 5_449_500,
  creancesMillimes: 1_500 * DT,
  dettesMillimes: 1_050 * DT,
  nbCreancesEnRetard: 0,
  nbDettesEnRetard: 1,
  depensesMoisMillimes: 1_750_500,
};

describe('montantCourt', () => {
  it('shortens to one decimal with the unit written, and leaves amounts under 1 000 DT alone', () => {
    expect(montantCourt(12_345_250)).toBe(`12,3${NBSP}k${NBSP}DT`);
    expect(montantCourt(-12_345_250)).toBe(`−12,3${NBSP}k${NBSP}DT`);
    expect(montantCourt(1_000_000)).toBe(`1${NBSP}k${NBSP}DT`);
    expect(montantCourt(2_500_000_000)).toBe(`2,5${NBSP}M${NBSP}DT`);
    expect(montantCourt(999_960_000)).toBe(`1${NBSP}M${NBSP}DT`);
    expect(montantCourt(500_000)).toBe(`500,000${NBSP}DT`);
  });
});

describe('miseEnPage', () => {
  const figures = [5_449_500, 1_500 * DT, 1_050 * DT, 1_750_500];

  it('writes every amount in full, as large as fits, when they all fit', () => {
    const m = miseEnPage(figures, 280, 130, 0);

    expect(m.textes).toEqual([`5${NBSP}449,500${NBSP}DT`, `1${NBSP}500,000${NBSP}DT`, `1${NBSP}050,000${NBSP}DT`, `1${NBSP}750,500${NBSP}DT`]);
    expect(m.taille).toBeGreaterThanOrEqual(18);
    expect(m.taille).toBeLessThanOrEqual(30);
  });

  it('shortens only the amount that cannot fit in full at 18, and every chosen text fits its column', () => {
    const grand = 1_234_567_890; // 1 234 567,890 DT: 129 dp at 18, a column is 124
    const m = miseEnPage([grand, 1_500 * DT, 0, 750_250], 280, 130, 0);

    expect(m.textes[0]).toBe(`1,2${NBSP}M${NBSP}DT`);
    expect(m.textes.slice(1)).toEqual([`1${NBSP}500,000${NBSP}DT`, `0,000${NBSP}DT`, `750,250${NBSP}DT`]);
    m.textes.forEach((texte) => expect(largeurFigure(texte, m.taille)).toBeLessThanOrEqual(m.largeurTuile));
  });

  it('keeps the minus sign of a negative total', () => {
    expect(miseEnPage([-2_900 * DT, 0, 0, 0], 280, 130, 0).textes[0]).toBe(`−2${NBSP}900,000${NBSP}DT`);
  });

  it('makes the figures smaller on a shorter card or with late-credit lines, never under 14', () => {
    const haute = miseEnPage(figures, 280, 160, 0).taille;
    const normale = miseEnPage(figures, 280, 130, 0).taille;
    const avecRetard = miseEnPage(figures, 280, 130, 2).taille;
    const basse = miseEnPage(figures, 280, 100, 2);

    expect(haute).toBeGreaterThanOrEqual(normale);
    expect(normale).toBeGreaterThan(avecRetard);
    expect(basse.taille).toBeGreaterThanOrEqual(14);
    expect(normale).toBeGreaterThanOrEqual(18);
    expect(miseEnPage(figures, 280, 130, 0).avecPied).toBe(true);
    expect(basse.avecPied).toBe(false);
  });

  it('copes with a size the phone has not reported yet', () => {
    expect(miseEnPage(figures, 0, 0, 0)).toEqual(miseEnPage(figures, 280, 130, 0));
  });
});

describe('WidgetStats', () => {
  const arbre = (props: Partial<React.ComponentProps<typeof WidgetStats>> = {}) =>
    buildWidgetTree(<WidgetStats chiffres={chiffres} heure="14:32" largeur={280} hauteur={130} {...props} />);

  it('shows the four figures in order, the late credits and the time of the update', () => {
    expect(textes(arbre())).toEqual([
      'Total caisses',
      `5${NBSP}449,500${NBSP}DT`,
      'On nous doit',
      `1${NBSP}500,000${NBSP}DT`,
      'Nous devons',
      `1${NBSP}050,000${NBSP}DT`,
      'dont 1 en retard',
      'Dépenses du mois',
      `1${NBSP}750,500${NBSP}DT`,
      'Mis à jour 14:32',
    ]);
  });

  it('opens the Accueil by deep link, and reads the figures aloud', () => {
    const racine = arbre();

    expect(racine.props.clickAction).toBe('OPEN_URI');
    expect(racine.props.clickActionData).toEqual({ uri: LIEN_STATS });
    expect(LIEN_STATS).toBe('gestionferme://accueil');
    expect(racine.props.accessibilityLabel).toContain(`Total caisses : 5${NBSP}449,500 dinars`);
    expect(racine.props.accessibilityLabel).toContain(`Nous devons : 1${NBSP}050,000 dinars, dont 1 en retard`);
    expect(racine.props.accessibilityLabel).toContain('Mis à jour à 14:32');
  });

  it('says « moins » for a negative total, aloud', () => {
    expect(accessibilite({ ...chiffres, totalCaissesMillimes: -2_900 * DT }, '09:05')).toContain(`Total caisses : moins 2${NBSP}900,000 dinars`);
  });

  it('draws the calm « Ouvrez Firemti » card when the figures cannot be read', () => {
    const racine = arbre({ chiffres: null });

    expect(textes(racine)).toEqual(['FIREMTI', 'Ouvrez Firemti pour afficher vos chiffres']);
    expect(racine.props.clickAction).toBe('OPEN_URI');
  });

  it('leaves the footer out of a card too short for it, rather than shrink the figures', () => {
    expect(textes(arbre({ hauteur: 90 }))).not.toContain('Mis à jour 14:32');
  });
});

describe('dessinerStats and the task handler', () => {
  const info: WidgetInfo = {
    widgetName: 'StatsFerme',
    widgetId: 7,
    width: 280,
    height: 130,
    screenInfo: { screenHeightDp: 800, screenWidthDp: 360, density: 3, densityDpi: 480 },
  };
  const ouvrir = openDatabaseAsync as jest.Mock;

  beforeEach(() => {
    ouvrir.mockReset();
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const dessin = async () => buildWidgetTree(await dessinerStats(info));

  it('reads the database through a connection of its own, read only, and closes it', async () => {
    const db = await createMigratedTestDb();
    const closeAsync = jest.fn(async () => db.close());
    const execAsync = jest.spyOn(db, 'execAsync');
    ouvrir.mockResolvedValue(Object.assign(db, { closeAsync }));

    const tout = textes(await dessin());

    expect(ouvrir).toHaveBeenCalledWith('gestion-ferme.db', { useNewConnection: true });
    expect(execAsync).toHaveBeenCalledWith(expect.stringContaining('PRAGMA query_only = ON'));
    expect(closeAsync).toHaveBeenCalledTimes(1);
    expect(tout).toContain('Total caisses');
    expect(tout).toContain(`0,000${NBSP}DT`);
    expect(tout.find((t) => t.startsWith('Mis à jour'))).toMatch(/^Mis à jour \d\d:\d\d$/);
  });

  it('falls back to « Ouvrez Firemti » when the database cannot be opened', async () => {
    ouvrir.mockRejectedValue(new Error('database is locked'));

    expect(textes(await dessin())).toContain('Ouvrez Firemti pour afficher vos chiffres');
  });

  it('falls back, and closes, when the database has not been migrated by the app yet', async () => {
    const db = createTestDb();
    const closeAsync = jest.fn(async () => db.close());
    ouvrir.mockResolvedValue(Object.assign(db, { closeAsync }));

    expect(textes(await dessin())).toContain('Ouvrez Firemti pour afficher vos chiffres');
    expect(closeAsync).toHaveBeenCalledTimes(1);
  });

  it('draws « Chiffres » for the StatsFerme widget, and the quick-add widgets without opening the database', async () => {
    ouvrir.mockRejectedValue(new Error('no database'));
    const renderWidget = jest.fn();

    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_UPDATE', renderWidget });
    expect(renderWidget).toHaveBeenCalledTimes(1);
    expect(ouvrir).toHaveBeenCalledTimes(1);

    renderWidget.mockClear();
    ouvrir.mockClear();
    await widgetTaskHandler({ widgetInfo: { ...info, widgetName: 'AjoutCaisse' }, widgetAction: 'WIDGET_ADDED', renderWidget });
    expect(renderWidget).toHaveBeenCalledTimes(1);
    expect(ouvrir).not.toHaveBeenCalled();

    renderWidget.mockClear();
    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_CLICK', renderWidget });
    await widgetTaskHandler({ widgetInfo: { ...info, widgetName: 'Inconnu' }, widgetAction: 'WIDGET_UPDATE', renderWidget });
    expect(renderWidget).not.toHaveBeenCalled();
  });
});
