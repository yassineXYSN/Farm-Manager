import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';

import { listApprovisionnements } from '../../../db/approvisionnement';
import { createCaisse } from '../../../db/caisses';
import { createEmploye, listPointagesDuJour } from '../../../db/employes';
import { getDerniersChoix, setDerniersChoix } from '../../../db/rapide';
import { listRubriques } from '../../../db/rubriques';
import { createMouvement, createProduit, getStockProduit, listSitesStock, trouverOuCreerSite } from '../../../db/stock';
import { createTransaction, listTransactions } from '../../../db/transactions';
import { createSite, listVentes } from '../../../db/ventes';
import { createMigratedTestDb, type TestDb } from '../../../test-utils/createMigratedTestDb';
import { AjoutAchatScreen } from '../AjoutAchatScreen';
import { PointageScreen } from '../../employes/PointageScreen';
import { AjoutCaisseScreen } from '../AjoutCaisseScreen';
import { AjoutStockScreen } from '../AjoutStockScreen';
import { AjoutVenteScreen } from '../AjoutVenteScreen';

// The widgets' quick-add screens on real SQLite, opened as a widget opens
// them (depuis=widget): filled in a few taps, saved, then the screen closes
// and the app goes behind the home screen with a message.

let mockDb: TestDb;
jest.mock('../../../db/useDb', () => ({ useDb: () => mockDb }));
jest.mock('../../../utils/dates', () => ({
  ...jest.requireActual('../../../utils/dates'),
  todayIso: () => '2026-09-29',
  yesterdayIso: () => '2026-09-28',
}));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: Object.assign(() => null, { glyphMap: {} }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/elements', () => ({ ...jest.requireActual('@react-navigation/elements'), useHeaderHeight: () => 0 }));
const mockNavigation = {
  addListener: jest.fn(() => () => undefined),
  goBack: jest.fn(),
  canGoBack: jest.fn(() => true),
  navigate: jest.fn(),
  replace: jest.fn(),
  setOptions: jest.fn(),
  dispatch: jest.fn(),
};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

/** Props as a widget's deep link gives them. */
const depuisWidget = <P,>(name: string) =>
  ({ navigation: mockNavigation, route: { key: `${name}-1`, name, params: { depuis: 'widget' } } }) as unknown as P;

async function ouvrir(ecran: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return render(<QueryClientProvider client={client}>{ecran}</QueryClientProvider>);
}
const ouvrirCaisse = () => ouvrir(<AjoutCaisseScreen {...depuisWidget<Parameters<typeof AjoutCaisseScreen>[0]>('AjoutCaisse')} />);
const ouvrirVente = () => ouvrir(<AjoutVenteScreen {...depuisWidget<Parameters<typeof AjoutVenteScreen>[0]>('AjoutVente')} />);
const ouvrirStock = () => ouvrir(<AjoutStockScreen {...depuisWidget<Parameters<typeof AjoutStockScreen>[0]>('AjoutStock')} />);
const ouvrirPointage = () => ouvrir(<PointageScreen {...depuisWidget<Parameters<typeof PointageScreen>[0]>('Pointage')} />);
const ouvrirAchat = () => ouvrir(<AjoutAchatScreen {...depuisWidget<Parameters<typeof AjoutAchatScreen>[0]>('AjoutAchat')} />);

let sortie: jest.SpyInstance;
let toast: jest.SpyInstance;
beforeEach(async () => {
  mockDb = await createMigratedTestDb();
  jest.clearAllMocks();
  // The widgets are Android's: the screens take their Android path.
  jest.replaceProperty(Platform, 'OS', 'android');
  sortie = jest.spyOn(BackHandler, 'exitApp').mockImplementation(() => undefined);
  toast = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => undefined);
});
afterEach(() => mockDb.close());

describe('+ Caisse', () => {
  it('opens on the last caisse, fills the rubrique from a tapped suggestion, saves and goes back home', async () => {
    const cereales = await createCaisse(mockDb, { nom: 'Céréales' });
    const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
    const mazout = (await listRubriques(mockDb)).find((r) => r.nom === 'Mazout')!.id;
    await createTransaction(mockDb, vignes, { date: '2026-09-20', designation: 'mazout tracteur', rubriqueId: mazout, depenseMillimes: 1 });
    await setDerniersChoix(mockDb, { caisseId: vignes });

    await ouvrirCaisse();
    await fireEvent.changeText(await screen.findByLabelText('Montant'), '40');
    // What he typed before in this caisse is offered as soon as he is on the désignation.
    await fireEvent(screen.getByLabelText('Désignation'), 'focus');
    await fireEvent.press(await screen.findByText('mazout tracteur'));
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await listTransactions(mockDb, cereales)).toHaveLength(0);
    expect((await listTransactions(mockDb, vignes)).pop()).toMatchObject({
      date: '2026-09-29',
      designation: 'mazout tracteur',
      rubriqueNom: 'Mazout',
      depenseMillimes: 40_000,
    });
    expect(mockNavigation.goBack).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Dépense de 40,000'), ToastAndroid.LONG);
  });

  it('stays open after "en ajouter une autre", ready for the next one', async () => {
    const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
    await ouvrirCaisse();
    await fireEvent.changeText(await screen.findByLabelText('Montant'), '15');
    await fireEvent.changeText(screen.getByLabelText('Désignation'), 'pain ouvriers');
    await fireEvent.press(screen.getByText('Enregistrer et en ajouter une autre'));

    expect(await screen.findByText(/Dépense de 15,000.*enregistrée dans « Vignes »/)).toBeTruthy();
    expect(sortie).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Montant').props.value).toBe('');
    expect(await listTransactions(mockDb, vignes)).toHaveLength(1);
    expect((await getDerniersChoix(mockDb)).caisseId).toBe(vignes);
  });

  it('only lets the global caisse take an entrée (R28)', async () => {
    const globale = await createCaisse(mockDb, { nom: 'Alimentation', globale: true });
    const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
    await setDerniersChoix(mockDb, { caisseId: vignes });
    await ouvrirCaisse();
    expect(await screen.findByText("Dépense seulement : seule la caisse globale reçoit de l'argent.")).toBeTruthy();
    expect(screen.queryByText('Entrée')).toBeNull();

    await fireEvent.press(screen.getByText('Alimentation'));
    await fireEvent.press(await screen.findByText('Entrée'));
    await fireEvent.changeText(screen.getByLabelText('Montant'), '500');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await listTransactions(mockDb, globale)).toMatchObject([{ entreeMillimes: 500_000, depenseMillimes: 0 }]);
    expect(await listTransactions(mockDb, vignes)).toEqual([]);
  });

  it('says what is missing instead of saving', async () => {
    await createCaisse(mockDb, { nom: 'Vignes' });
    await ouvrirCaisse();
    await fireEvent.press(await screen.findByText('Enregistrer'));
    expect(await screen.findByText('Indiquez le montant.')).toBeTruthy();
    expect(sortie).not.toHaveBeenCalled();
  });
});

describe('+ Vente', () => {
  it('records a sale on credit: the client owes what was not paid today', async () => {
    const site = await createSite(mockDb, 'Mehrine');
    await ouvrirVente();
    await fireEvent.changeText(await screen.findByLabelText('Montant de la vente'), '1700');
    await fireEvent.press(screen.getByText('À crédit'));
    await fireEvent.changeText(screen.getByLabelText('Client'), 'Karim');
    await fireEvent.changeText(screen.getByLabelText("Payé aujourd'hui"), '500');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await listVentes(mockDb, site)).toMatchObject([{ montantMillimes: 1_700_000, montantCreditMillimes: 1_200_000, clientNom: 'Karim' }]);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Karim doit 1'), ToastAndroid.LONG);
  });
});

describe('+ Achat', () => {
  it('records a purchase owed to its supplier, never in a caisse (R27)', async () => {
    const vignes = await createCaisse(mockDb, { nom: 'Vignes' });
    await setDerniersChoix(mockDb, { sourceAchat: 'interne' });
    await ouvrirAchat();
    expect(await screen.findByText('Un achat est toujours à crédit : il apparaît dans Crédits, « Nous devons ».')).toBeTruthy();
    expect(screen.queryByText(/caisse/i)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Valeur'), '900');
    await fireEvent.changeText(screen.getByLabelText('Produit'), 'Engrais');
    await fireEvent.press(screen.getByText('Enregistrer'));
    expect(await screen.findByText('Indiquez le fournisseur : un achat est toujours à crédit.')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Fournisseur'), 'Coop');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await listApprovisionnements(mockDb, 'interne')).toMatchObject([
      { produit: 'Engrais', valeurMillimes: 900_000, fournisseurNom: 'Coop', montantCreditMillimes: 900_000, creditResteMillimes: 900_000 },
    ]);
    expect(await listTransactions(mockDb, vignes)).toEqual([]);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('vous le devez à Coop'), ToastAndroid.LONG);
  });
});

describe('+ Stock', () => {
  const produit = (nom: string, unite = 'kg') => createProduit(mockDb, { nom, unite });

  it('finds the product by what is typed, remembers the site, saves and goes back home', async () => {
    const soufre = await produit('soufre');
    await produit('venol', 'l');
    await trouverOuCreerSite(mockDb, 'Mehrine');
    const borj = await trouverOuCreerSite(mockDb, 'Borj Touta');
    await setDerniersChoix(mockDb, { siteStockId: borj });

    await ouvrirStock();
    await fireEvent.changeText(await screen.findByLabelText('Produit'), 'SOU');
    expect(screen.queryByText('venol')).toBeNull();
    await fireEvent.press(screen.getByText('soufre'));
    await fireEvent.changeText(screen.getByLabelText('Quantité'), '25,5');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(await getStockProduit(mockDb, soufre)).toMatchObject({ totalMilli: 25_500, parSite: [{ siteNom: 'Borj Touta', milli: 25_500 }] });
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/Entrée de 25,5.kg de « soufre » enregistrée à Borj Touta\./), ToastAndroid.LONG);
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('offers the products he moved last, not the whole list, and records a sortie', async () => {
    const [a, b] = [await produit('azote'), await produit('bore')];
    for (const nom of ['cuivre', 'derris', 'engrais']) {
      await produit(nom);
    }
    const site = await trouverOuCreerSite(mockDb, 'Mehrine');
    await createMouvement(mockDb, { produitId: b, siteId: site, date: '2026-09-20', sens: 'entree', quantiteMilli: 10_000 });
    await createMouvement(mockDb, { produitId: a, siteId: site, date: '2026-09-21', sens: 'entree', quantiteMilli: 10_000 });

    await ouvrirStock();
    await fireEvent(await screen.findByLabelText('Produit'), 'focus');
    expect(await screen.findByText('azote')).toBeTruthy();
    expect(screen.getByText('bore')).toBeTruthy();
    expect(screen.queryByText('cuivre')).toBeNull();

    await fireEvent.press(screen.getByText('Sortie'));
    await fireEvent.press(screen.getByText('bore'));
    await fireEvent.changeText(screen.getByLabelText('Quantité'), '3');
    await fireEvent.press(screen.getByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect((await getStockProduit(mockDb, b))?.totalMilli).toBe(7_000);
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('Sortie de 3'), ToastAndroid.LONG);
  });

  it('asks for the product before anything else, and for a quantity', async () => {
    await produit('soufre');
    const site = await trouverOuCreerSite(mockDb, 'Mehrine');
    await ouvrirStock();
    await fireEvent.press(await screen.findByText('Enregistrer'));
    expect(await screen.findByText('Choisissez le produit.')).toBeTruthy();

    await fireEvent(screen.getByLabelText('Produit'), 'focus');
    await fireEvent.press(screen.getByText('soufre'));
    await fireEvent.press(screen.getByText('Enregistrer'));
    expect(await screen.findByText(/Entrez une quantité supérieure à zéro/)).toBeTruthy();
    expect(sortie).not.toHaveBeenCalled();
    expect(site).toBeGreaterThan(0);
  });

  it('stays open after "en ajouter un autre", on the same site and side, for the next product', async () => {
    const soufre = await produit('soufre');
    const site = await trouverOuCreerSite(mockDb, 'Mehrine');
    await ouvrirStock();
    await fireEvent(await screen.findByLabelText('Produit'), 'focus');
    await fireEvent.press(await screen.findByText('soufre'));
    await fireEvent.changeText(screen.getByLabelText('Quantité'), '10');
    await fireEvent.press(screen.getByText('Enregistrer et en ajouter un autre'));

    expect(await screen.findByText(/Entrée de 10.kg de « soufre » enregistrée à Mehrine/)).toBeTruthy();
    expect(sortie).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Produit').props.value).toBe('');
    expect(screen.getByLabelText('Quantité').props.value).toBe('');
    expect((await getStockProduit(mockDb, soufre))?.totalMilli).toBe(10_000);
    expect((await getDerniersChoix(mockDb)).siteStockId).toBe(site);
  });

  it('creates the first site on the spot', async () => {
    const soufre = await produit('soufre');
    await ouvrirStock();
    await fireEvent.changeText(await screen.findByLabelText('Produit'), 'Soufre');
    await fireEvent.changeText(screen.getByLabelText('Quantité'), '4');
    await fireEvent.press(screen.getByText('Nouveau site…'));
    await fireEvent.changeText(await screen.findByLabelText('Nom du site'), 'Mellaha');
    await fireEvent.press(screen.getByText('Ajouter'));
    await waitFor(() => expect(screen.getByLabelText('Quantité')).toBeTruthy());
    await fireEvent.press(await screen.findByText('Enregistrer'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect((await listSitesStock(mockDb)).map((site) => site.nom)).toEqual(['Mellaha']);
    expect((await getStockProduit(mockDb, soufre))?.parSite).toMatchObject([{ siteNom: 'Mellaha', milli: 4_000 }]);
  });

  it('sends him to create a product when there is none', async () => {
    await ouvrirStock();
    await fireEvent.press(await screen.findByText('Créer un produit'));
    expect(mockNavigation.replace).toHaveBeenCalledWith('ProduitForm', {});
  });
});

describe('+ Pointage', () => {
  it('closes with "Terminé" once the day is recorded, and says how many came', async () => {
    const ali = await createEmploye(mockDb, { nom: 'Ali', salaireJourMillimes: 35_000 });
    await createEmploye(mockDb, { nom: 'Béchir', salaireJourMillimes: 40_000 });

    await ouvrirPointage();
    await fireEvent.press((await screen.findAllByText('Journée'))[0]);
    await waitFor(async () => expect((await listPointagesDuJour(mockDb, '2026-09-29')).find((p) => p.employeId === ali)?.demi).toBe(2));
    await fireEvent.press(screen.getByText('Terminé'));

    await waitFor(() => expect(sortie).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith('Pointage du 29/09/2026 : 1 présent sur 2.', ToastAndroid.LONG);
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('offers to add the first employee when there is none', async () => {
    await ouvrirPointage();
    await fireEvent.press(await screen.findByText('Ajouter un employé'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('EmployeForm', {});
  });
});
