import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { SelectModal } from '../../components/SelectModal';
import { getAccueilData, type AccueilData, type Activite } from '../../db/accueil';
import { useDb } from '../../db/useDb';
import { plural } from '../../db/validate';
import { colors, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { daysBetween, todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { useSauvegardesLocales } from '../sauvegarde/queries';
import {
  Actions,
  Activites,
  AFaire,
  Bandes,
  BlocErreur,
  chiffreStyle,
  EnTete,
  parle,
  PremiersPas,
  Registre,
  Squelette,
  Tresor,
  type CleAction,
  type Rangee,
} from './blocs';
import { echeance, taches, type Tache } from './taches';

// The Accueil answers, top to bottom, what he opens the app for: how much is
// left in the caisses and what went out this month; what is late or due
// (only when something is); the daily entries, one tap each; where the money
// went, caisse by caisse; one figure per module; the last entries. A new
// install shows the first steps instead. Each block is read on its own: one
// that fails says so in its place and the others still show.

const accueilKey = (today: string) => ['accueil', today] as const;

/** Nothing recorded at all: a new install (or a phone waiting for its backup). */
function estVide(data: AccueilData): boolean {
  const { caisses, credits, ventes, stock, employes, activite } = data;
  return (
    caisses.ok &&
    caisses.data.caisses.length === 0 &&
    credits.ok &&
    credits.data.ouverts.length === 0 &&
    ventes.ok &&
    ventes.data.nbSites === 0 &&
    stock.ok &&
    stock.data.nbProduits === 0 &&
    employes.ok &&
    employes.data.nbEmployes === 0 &&
    activite.ok &&
    activite.data.length === 0
  );
}

const lesDeux = (parts: { nom: string; totalMillimes: number }[]) =>
  parts.length === 0 ? 'Aucun crédit en cours' : parts.map((p) => `${p.nom} ${formatDinars(p.totalMillimes)}`).join(' · ');

export function AccueilScreen() {
  const navigation = useNavigation();
  const db = useDb();
  const today = todayIso();
  const accueil = useQuery({ queryKey: accueilKey(today), queryFn: () => getAccueilData(db, today) });
  const sauvegardes = useSauvegardesLocales();
  const [choixPaiement, setChoixPaiement] = useState(false);

  // Its figures come from every module, and a change in one does not always
  // invalidate the others (a salary paid from a caisse): read them again
  // each time he comes back here.
  const { refetch } = accueil;
  const relireSauvegardes = sauvegardes.refetch;
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        void refetch();
        void relireSauvegardes();
      }),
    [navigation, refetch, relireSauvegardes],
  );
  const relire = () => {
    void refetch();
    void relireSauvegardes();
  };

  const data = accueil.data;
  const vide = data ? estVide(data) : false;
  const derniere = sauvegardes.data?.find((fichier) => fichier.type === 'sauvegarde');
  const liste = data
    ? taches({
        today,
        credits: data.credits.ok ? data.credits.data.ouverts : null,
        negatifs: data.stock.ok ? data.stock.data.negatifs : null,
        // Nothing to back up on a new install; unknown until the folder is read.
        sauvegarde: vide || !sauvegardes.isSuccess ? undefined : derniere ? derniere.tri.slice(0, 10) : null,
      })
    : [];
  const ouverts = data?.credits.ok ? data.credits.data.ouverts : [];

  const ouvrirTache = ({ ouvrir }: Tache) => {
    if (ouvrir.ecran === 'CreditDetail') navigation.navigate('CreditDetail', { creditId: ouvrir.creditId });
    else if (ouvrir.ecran === 'ProduitDetail') navigation.navigate('ProduitDetail', { produitId: ouvrir.produitId });
    else navigation.navigate('Parametres');
  };

  const agir = (cle: CleAction) => {
    switch (cle) {
      case 'caisse':
        return navigation.navigate('AjoutCaisse');
      case 'vente':
        return navigation.navigate('AjoutVente');
      case 'achat':
        return navigation.navigate('AjoutAchat');
      case 'stock':
        return navigation.navigate('AjoutStock');
      case 'pointage':
        return navigation.navigate('Pointage');
      case 'credit':
        return navigation.navigate('CreditForm', {});
      case 'paiement':
        // Without the list of credits, the Crédits tab still has them.
        return data?.credits.ok ? setChoixPaiement(true) : navigation.navigate('Onglets', { screen: 'Credits' });
    }
  };

  const ouvrirActivite = (a: Activite) => {
    switch (a.sorte) {
      case 'operation':
        return navigation.navigate('CaisseDetail', { caisseId: a.caisseId });
      case 'vente':
        return navigation.navigate('SiteDetail', { siteId: a.siteId });
      case 'achat':
        return navigation.navigate('ApproForm', { source: a.source, approId: a.id });
      case 'paiement':
        return navigation.navigate('CreditDetail', { creditId: a.creditId });
    }
  };

  const enErreur = (cle: string, titre: string, erreur: unknown): Rangee => ({
    cle,
    titre,
    chiffre: null,
    chiffreParle: '',
    detail: `${errorMessage(erreur)} Touchez pour réessayer.`,
    etiquette: { label: 'Lecture impossible', ton: 'danger' },
    a11y: 'Relit les chiffres',
    onPress: relire,
  });

  /** One row per module, each from its own block: a block that failed is a row saying so. */
  const rangees = (d: AccueilData): Rangee[] => {
    const lignes: Rangee[] = [];
    const versCredits = () => navigation.navigate('Onglets', { screen: 'Credits' });

    if (!d.ventes.ok) {
      lignes.push(enErreur('ventes', 'Ventes', d.ventes.erreur));
    } else {
      const v = d.ventes.data;
      lignes.push({
        cle: 'ventes',
        titre: 'Ventes',
        chiffre: v.nbSites > 0 ? <Amount millimes={v.totalVentesMillimes} kind="vente" style={chiffreStyle.chiffre} /> : null,
        chiffreParle: v.nbSites > 0 ? parle(v.totalVentesMillimes) : '',
        detail: v.nbSites > 0 ? `Encaissé ${formatDinars(v.totalEncaisseMillimes)} · ${plural(v.nbSites, 'site')}` : "Aucun site de vente pour l'instant",
        a11y: 'Ouvre les ventes',
        onPress: () => navigation.navigate('Onglets', { screen: 'Ventes' }),
      });
    }

    if (!d.credits.ok) {
      lignes.push(enErreur('credits', 'Crédits', d.credits.erreur));
    } else {
      const { totaux, debiteurs, crediteurs } = d.credits.data;
      const retard = (n: number) => (n > 0 ? { label: `${n} en retard`, ton: 'danger' as const } : undefined);
      lignes.push(
        {
          cle: 'creances',
          titre: 'On nous doit',
          chiffre: <Text style={[chiffreStyle.chiffre, { color: colors.success }]}>{formatDinars(totaux.creancesMillimes)}</Text>,
          chiffreParle: parle(totaux.creancesMillimes),
          detail: lesDeux(debiteurs),
          etiquette: retard(totaux.nbCreancesEnRetard),
          a11y: 'Ouvre les crédits',
          onPress: versCredits,
        },
        {
          cle: 'dettes',
          titre: 'Nous devons',
          chiffre: <Text style={[chiffreStyle.chiffre, { color: colors.danger }]}>{formatDinars(totaux.dettesMillimes)}</Text>,
          chiffreParle: parle(totaux.dettesMillimes),
          detail: lesDeux(crediteurs),
          etiquette: retard(totaux.nbDettesEnRetard),
          a11y: 'Ouvre les crédits',
          onPress: versCredits,
        },
      );
    }

    if (!d.stock.ok) {
      lignes.push(enErreur('stock', 'Stock', d.stock.erreur));
    } else {
      const { nbProduits, negatifs } = d.stock.data;
      lignes.push({
        cle: 'stock',
        titre: 'Stock',
        chiffre: nbProduits > 0 ? <Text style={chiffreStyle.chiffre}>{plural(nbProduits, 'produit')}</Text> : null,
        chiffreParle: nbProduits > 0 ? plural(nbProduits, 'produit') : '',
        detail:
          nbProduits === 0
            ? "Aucun produit pour l'instant"
            : negatifs.length > 0
              ? `${plural(negatifs.length, 'produit')} en stock négatif`
              : 'Aucun stock négatif',
        a11y: 'Ouvre le stock',
        onPress: () => navigation.navigate('Stock'),
      });
    }

    if (!d.employes.ok) {
      lignes.push(enErreur('employes', 'Employés', d.employes.erreur));
    } else {
      const e = d.employes.data;
      const pointage = e.nbActifs === 0 ? null : e.pointesAujourdhui > 0 ? 'pointage du jour fait' : 'pointage du jour à faire';
      const paye = e.nbAPayer > 0 ? `À payer à ${plural(e.nbAPayer, 'employé')}` : 'Tout le monde est payé';
      lignes.push({
        cle: 'employes',
        titre: 'Employés',
        chiffre: e.nbEmployes > 0 ? <Text style={chiffreStyle.chiffre}>{formatDinars(e.aPayerMillimes)}</Text> : null,
        chiffreParle: e.nbEmployes > 0 ? `à payer ${parle(e.aPayerMillimes)}` : '',
        detail: e.nbEmployes === 0 ? "Aucun employé pour l'instant" : [paye, pointage].filter(Boolean).join(' · '),
        a11y: 'Ouvre les employés',
        onPress: () => navigation.navigate('Employes'),
      });
    }
    return lignes;
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={accueil.isRefetching && !accueil.isPending}
            onRefresh={relire}
            colors={[colors.text]}
            progressBackgroundColor={colors.accent}
          />
        }
      >
        {accueil.isPending ? (
          <>
            <Squelette hauteur={176} />
            <Squelette hauteur={240} />
            <Squelette hauteur={200} />
          </>
        ) : !data ? (
          <BlocErreur titre="Accueil" erreur={accueil.error} onRetry={relire} />
        ) : vide ? (
          <PremiersPas
            onCreer={() => navigation.navigate('CaisseForm', {})}
            onImporter={() => navigation.navigate('ImportExcel')}
            onRestaurer={() => navigation.navigate('Restauration')}
          />
        ) : (
          <>
            {!data.caisses.ok ? (
              <BlocErreur titre="Caisses" erreur={data.caisses.erreur} onRetry={relire} />
            ) : data.caisses.data.caisses.length === 0 ? (
              <View style={styles.aucune}>
                <EnTete titre="Caisses" />
                <Text style={type.body}>Aucune caisse : créez d'abord la caisse globale, là où l'argent entre.</Text>
                <BigButton variant="secondary" icon="plus" label="Créer une caisse" onPress={() => navigation.navigate('CaisseForm', {})} />
              </View>
            ) : (
              <Tresor data={data.caisses.data} onStats={() => navigation.navigate('Statistiques', { vue: 'caisses' })} />
            )}

            {liste.length > 0 ? <AFaire taches={liste} onOuvrir={ouvrirTache} /> : null}

            <Actions onAction={agir} />

            {data.caisses.ok && data.caisses.data.caisses.length > 0 ? (
              <Bandes
                data={data.caisses.data}
                onCaisse={(caisseId) => navigation.navigate('CaisseDetail', { caisseId })}
                onTout={() => navigation.navigate('Onglets', { screen: 'Caisses' })}
                onBilan={(caisseId) => navigation.navigate('BilanGlobal', { caisseId })}
              />
            ) : null}

            <Registre rangees={rangees(data)} />

            {data.activite.ok ? (
              <Activites lignes={data.activite.data} today={today} onOuvrir={ouvrirActivite} />
            ) : (
              <BlocErreur titre="Dernières opérations" erreur={data.activite.erreur} onRetry={relire} />
            )}
          </>
        )}
      </ScrollView>

      <SelectModal
        visible={choixPaiement}
        title="Paiement de quel crédit ?"
        emptyText="Aucun crédit en cours."
        options={ouverts.map((credit) => ({
          key: String(credit.id),
          label: `${credit.contrepartieNom} — ${formatDinars(credit.resteMillimes)}`,
          sublabel: [
            credit.type === 'client' ? 'On nous doit' : 'Nous devons',
            credit.dateEcheance ? echeance(daysBetween(today, credit.dateEcheance)) : 'sans échéance',
          ].join(' · '),
        }))}
        onSelect={(key) => {
          setChoixPaiement(false);
          navigation.navigate('PaiementForm', { creditId: Number(key) });
        }}
        onClose={() => setChoixPaiement(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, paddingTop: spacing.sm, gap: spacing.lg - 4, paddingBottom: spacing.xl },
  aucune: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.text,
    padding: spacing.md,
    gap: spacing.md,
  },
});
