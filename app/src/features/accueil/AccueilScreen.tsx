import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { SelectModal } from '../../components/SelectModal';
import type { TotauxCredits } from '../../db/stats';
import { plural } from '../../db/validate';
import { colors, fontSize, minTouchSize, radius, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { sideLabel } from '../credits/creditForm';
import { Carte } from '../stats/Carte';
import { useAchatsParSource, useResumeCaisses, useTotauxCredits, useVentesStats } from '../stats/queries';
import { choixRapide, type Choix } from './choixRapide';

// The numbers he looks at every day, each from the same function as its
// module's own screen, and a button for each thing he records. No chart here:
// the Accueil must open even on a dev client without the chart modules.

type Demande = { titre: string; options: Choix[]; ouvrir: (id: number) => void };

export function AccueilScreen() {
  const navigation = useNavigation();
  const caisses = useResumeCaisses();
  const credits = useTotauxCredits();
  const ventes = useVentesStats();
  const achats = useAchatsParSource();
  const [demande, setDemande] = useState<Demande | null>(null);
  const requetes = [caisses, credits, ventes, achats];

  if (requetes.some((requete) => requete.isPending)) {
    return <Loading />;
  }
  const error = requetes.find((requete) => requete.error)?.error;

  const nouvelleOperation = () => {
    const choix = choixRapide((caisses.data?.caisses ?? []).map(({ id, nom }) => ({ id, nom })));
    const ouvrir = (caisseId: number) => navigation.navigate('TransactionForm', { caisseId });
    if (choix.type === 'creer') {
      navigation.navigate('CaisseForm', {});
    } else if (choix.type === 'direct') {
      ouvrir(choix.id);
    } else {
      setDemande({ titre: 'Dans quelle caisse ?', options: choix.options, ouvrir });
    }
  };

  const nouvelleVente = () => {
    const choix = choixRapide((ventes.data?.sites ?? []).map(({ id, nom }) => ({ id, nom })));
    const ouvrir = (siteId: number) => navigation.navigate('VenteForm', { siteId });
    if (choix.type === 'creer') {
      navigation.navigate('SiteForm', {});
    } else if (choix.type === 'direct') {
      ouvrir(choix.id);
    } else {
      setDemande({ titre: 'Pour quel site ?', options: choix.options, ouvrir });
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={requetes.some((requete) => requete.isRefetching)}
            onRefresh={() => requetes.forEach((requete) => void requete.refetch())}
            colors={[colors.primary]}
          />
        }
      >
        {error ? <ErrorText message={errorMessage(error)} /> : null}

        {caisses.data ? (
          <Carte titre="Caisses" onPress={() => navigation.navigate('Onglets', { screen: 'Caisses' })} actionLabel="Ouvrir les caisses">
            {caisses.data.caisses.length === 0 ? (
              <>
                <Text style={styles.muted}>Aucune caisse.</Text>
                <BigButton variant="secondary" icon="plus" label="Créer une caisse" onPress={() => navigation.navigate('CaisseForm', {})} />
              </>
            ) : (
              <>
                {caisses.data.caisses.map((caisse) => (
                  <Pressable
                    key={caisse.id}
                    onPress={() => navigation.navigate('CaisseDetail', { caisseId: caisse.id })}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.ligne, styles.caisse, pressed && styles.pressed]}
                  >
                    <Text style={styles.nom} numberOfLines={2}>
                      {caisse.nom}
                    </Text>
                    <Amount millimes={caisse.soldeMillimes} kind="solde" style={styles.montant} />
                  </Pressable>
                ))}
                <View style={styles.total}>
                  <View style={styles.ligne}>
                    <Text style={styles.totalLabel}>Total caisses</Text>
                    <Amount millimes={caisses.data.totalSoldeMillimes} kind="solde" style={styles.totalMontant} />
                  </View>
                  <Text style={styles.muted}>Somme des soldes de toutes les caisses</Text>
                </View>
              </>
            )}
          </Carte>
        ) : null}

        {credits.data ? (
          <Carte titre="Crédits" onPress={() => navigation.navigate('Onglets', { screen: 'Credits' })} actionLabel="Ouvrir les crédits">
            <LigneCredit titre="Créances" cote={sideLabel('client')} couleur={colors.success} {...creances(credits.data)} />
            <LigneCredit titre="Dettes" cote={sideLabel('fournisseur')} couleur={colors.danger} {...dettes(credits.data)} />
          </Carte>
        ) : null}

        {ventes.data ? (
          <Carte titre="Ventes" onPress={() => navigation.navigate('Onglets', { screen: 'Ventes' })} actionLabel="Ouvrir les ventes">
            <View style={styles.ligne}>
              <Text style={styles.label}>Total ventes</Text>
              <Text style={styles.valeur}>{formatDinars(ventes.data.total.totalVentesMillimes)}</Text>
            </View>
            <View style={styles.ligne}>
              <Text style={styles.label}>Total encaissé</Text>
              <Text style={styles.valeur}>{formatDinars(ventes.data.total.totalEncaisseMillimes)}</Text>
            </View>
          </Carte>
        ) : null}

        {achats.data ? (
          <Carte
            titre="Approvisionnement"
            onPress={() => navigation.navigate('Onglets', { screen: 'Approvisionnement' })}
            actionLabel="Ouvrir l'approvisionnement"
          >
            <View style={styles.ligne}>
              <Text style={styles.label}>Total achats</Text>
              <Text style={styles.valeur}>{formatDinars(achats.data.total.totalMillimes)}</Text>
            </View>
          </Carte>
        ) : null}

        <View style={styles.rapides}>
          <Rapide icon="cash-register" label="Nouvelle opération" onPress={nouvelleOperation} />
          <Rapide icon="fruit-grapes-outline" label="Nouvelle vente" onPress={nouvelleVente} />
          <Rapide
            icon="truck-delivery-outline"
            label="Nouvel approvisionnement"
            onPress={() => navigation.navigate('ApproForm', { source: 'interne' })}
          />
          <Rapide icon="handshake-outline" label="Nouveau crédit" onPress={() => navigation.navigate('CreditForm', {})} />
        </View>
        <BigButton variant="secondary" icon="chart-bar" label="Statistiques" onPress={() => navigation.navigate('Statistiques')} />
      </ScrollView>

      <SelectModal
        visible={demande !== null}
        title={demande?.titre ?? ''}
        options={(demande?.options ?? []).map((option) => ({ key: String(option.id), label: option.nom }))}
        onSelect={(key) => {
          demande?.ouvrir(Number(key));
          setDemande(null);
        }}
        onClose={() => setDemande(null)}
      />
    </View>
  );
}

const creances = (totaux: TotauxCredits) => ({
  millimes: totaux.creancesMillimes,
  nb: totaux.nbCreances,
  nbEnRetard: totaux.nbCreancesEnRetard,
});

const dettes = (totaux: TotauxCredits) => ({
  millimes: totaux.dettesMillimes,
  nb: totaux.nbDettes,
  nbEnRetard: totaux.nbDettesEnRetard,
});

interface LigneCreditProps {
  titre: string;
  /** "On nous doit" / "Nous devons", as on the Crédits screen (R9). */
  cote: string;
  couleur: string;
  millimes: number;
  nb: number;
  nbEnRetard: number;
}

function LigneCredit({ titre, cote, couleur, millimes, nb, nbEnRetard }: LigneCreditProps) {
  return (
    <View style={styles.credit}>
      <View style={styles.ligne}>
        <Text style={styles.nom}>
          {titre} <Text style={styles.cote}>· {cote.toLowerCase()}</Text>
        </Text>
        <Text style={[styles.montant, { color: couleur }]}>{formatDinars(millimes)}</Text>
      </View>
      <View style={styles.creditDetail}>
        <Text style={styles.muted}>{nb === 0 ? 'Aucun crédit en cours' : plural(nb, 'crédit')}</Text>
        {nbEnRetard > 0 ? (
          <View style={styles.retard}>
            <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.danger} />
            <Text style={styles.retardTexte}>{nbEnRetard} en retard</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Rapide({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.rapide, pressed && styles.rapidePressed]}>
      <MaterialCommunityIcons name={icon} size={28} color={colors.onPrimary} />
      <Text style={styles.rapideLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  caisse: { minHeight: 44, alignItems: 'center', borderRadius: radius },
  pressed: { backgroundColor: colors.surfacePressed },
  nom: { flex: 1, fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  montant: { fontSize: fontSize.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
  total: { gap: 2, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  totalLabel: { fontSize: fontSize.body, fontWeight: '700', color: colors.text },
  totalMontant: { fontSize: fontSize.title },
  label: { fontSize: fontSize.body, color: colors.textMuted },
  valeur: { fontSize: fontSize.body, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  muted: { fontSize: fontSize.label, color: colors.textMuted },
  credit: { gap: 2 },
  cote: { fontWeight: '400', color: colors.textMuted },
  creditDetail: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  retard: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  retardTexte: { fontSize: fontSize.label, fontWeight: '700', color: colors.danger },
  rapides: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rapide: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: minTouchSize + spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius,
    backgroundColor: colors.primary,
  },
  rapidePressed: { backgroundColor: colors.primaryPressed },
  rapideLabel: { fontSize: fontSize.label, fontWeight: '700', color: colors.onPrimary, textAlign: 'center' },
});
