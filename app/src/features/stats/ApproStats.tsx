import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import type { SourceAppro, SourceTotals } from '../../db/approvisionnement';
import { plural } from '../../db/validate';
import { chartColors, colors, fonts, fontSize, radii, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { SOURCES } from '../approvisionnement/approForm';
import { Carte } from './Carte';
import { Classement } from './Classement';
import { ParMois } from './ParMois';
import { useAchatsParSource, useAchatsStats, useCrediteurs } from './queries';
import { statsStyles } from './styles';

type Filtre = 'tout' | SourceAppro;

const FILTRES: { value: Filtre; label: string }[] = [{ value: 'tout', label: 'Tout' }, ...SOURCES];

/** What was bought on each side, from whom, what, month by month, and whom we still owe. */
export function ApproStats() {
  const navigation = useNavigation();
  const sources = useAchatsParSource();
  const crediteurs = useCrediteurs();
  const [filtre, setFiltre] = useState<Filtre>('tout');
  const achats = useAchatsStats(filtre === 'tout' ? null : filtre);

  if (sources.isPending || crediteurs.isPending) {
    return <Loading />;
  }
  const error = sources.error ?? crediteurs.error ?? achats.error;
  const aucun = filtre === 'tout' ? 'Aucun achat.' : 'Aucun achat de ce côté.';

  return (
    <ScrollView
      contentContainerStyle={statsStyles.content}
      refreshControl={
        <RefreshControl
          refreshing={sources.isRefetching || crediteurs.isRefetching || achats.isRefetching}
          onRefresh={() => {
            void sources.refetch();
            void crediteurs.refetch();
            void achats.refetch();
          }}
          colors={[colors.primary]}
        />
      }
    >
      {error ? <ErrorText message={errorMessage(error)} /> : null}
      {sources.data ? (
        <Carte titre="Par source">
          <View style={styles.tuiles}>
            <Tuile titre={SOURCES[0].label} totaux={sources.data.interne} />
            <Tuile titre={SOURCES[1].label} totaux={sources.data.externe} />
          </View>
          <View style={statsStyles.ligne}>
            <Text style={[statsStyles.ligneLabel, styles.gras]}>Total achats</Text>
            <Text style={statsStyles.ligneValeur}>{formatDinars(sources.data.total.totalMillimes)}</Text>
          </View>
          <View style={statsStyles.ligne}>
            <Text style={statsStyles.ligneLabel}>Reste à payer</Text>
            <Text style={[statsStyles.ligneValeur, sources.data.total.resteACreditMillimes > 0 && statsStyles.reste]}>
              {formatDinars(sources.data.total.resteACreditMillimes)}
            </Text>
          </View>
        </Carte>
      ) : null}
      {crediteurs.data ? (
        <Carte titre="À qui nous devons" sousTitre="Achats à crédit et autres crédits « Nous devons » : ce qui reste à payer.">
          <Classement
            classement={crediteurs.data}
            couleur={chartColors.depense}
            compte={(nb) => plural(nb, 'crédit')}
            autres={(nb) => `Autres : ${nb} fournisseurs`}
            vide="Nous ne devons rien."
            enRetard={(ligne) => ligne.enRetard}
          />
          {crediteurs.data.lignes.length > 0 ? (
            <>
              <View style={statsStyles.ligne}>
                <Text style={[statsStyles.ligneLabel, styles.gras]}>Dettes</Text>
                <Text style={statsStyles.ligneValeur}>{formatDinars(crediteurs.data.totalMillimes)}</Text>
              </View>
              <BigButton
                variant="secondary"
                icon="handshake-outline"
                label="Voir les crédits"
                onPress={() => navigation.navigate('Onglets', { screen: 'Credits' })}
              />
            </>
          ) : null}
        </Carte>
      ) : null}
      {/* The filter scopes every card below it. */}
      <SegmentedSwitch options={FILTRES} value={filtre} onChange={setFiltre} />
      {achats.data ? (
        <View style={[styles.detail, achats.isPlaceholderData && styles.enCours]}>
          <Carte titre="Par fournisseur">
            <Classement
              classement={achats.data.fournisseurs}
              couleur={chartColors.depense}
              sansNom="Sans fournisseur"
              compte={(nb) => plural(nb, 'achat')}
              autres={(nb) => `Autres : ${nb} fournisseurs`}
              vide={aucun}
            />
          </Carte>
          <Carte titre="Par produit">
            <Classement
              classement={achats.data.produits}
              couleur={chartColors.depense}
              compte={(nb) => plural(nb, 'achat')}
              autres={(nb) => `Autres : ${nb} produits`}
              vide={aucun}
            />
          </Carte>
          <Carte titre="Achats par mois">
            <ParMois
              mois={achats.data.mois.map((m) => m.mois)}
              series={[{ nom: 'Achats', couleur: chartColors.depense, valeursMillimes: achats.data.mois.map((m) => m.montantMillimes) }]}
              vide={aucun}
            />
          </Carte>
        </View>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}
    </ScrollView>
  );
}

function Tuile({ titre, totaux }: { titre: string; totaux: SourceTotals }) {
  return (
    <View style={styles.tuile}>
      <Text style={styles.tuileTitre}>{titre}</Text>
      <Text style={styles.tuileTotal}>{formatDinars(totaux.totalMillimes)}</Text>
      <Text style={statsStyles.label}>{totaux.nbAchats === 0 ? 'Aucun achat' : plural(totaux.nbAchats, 'achat')}</Text>
      <Text style={statsStyles.label}>
        Reste à payer :{' '}
        <Text style={totaux.resteACreditMillimes > 0 ? styles.resteTexte : undefined}>
          {formatDinars(totaux.resteACreditMillimes)}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gras: { fontFamily: fonts.bold, color: colors.text },
  tuiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tuile: {
    flexGrow: 1,
    flexBasis: 140,
    gap: 2,
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tuileTitre: { fontFamily: fonts.bold, fontSize: fontSize.label, color: colors.text },
  tuileTotal: { fontFamily: fonts.condensedBold, fontSize: fontSize.title, color: colors.text },
  resteTexte: { fontFamily: fonts.semibold, color: colors.danger },
  detail: { gap: spacing.md },
  // A switch of side keeps the previous figures, dimmed, until the new ones are read.
  enCours: { opacity: 0.5 },
});
