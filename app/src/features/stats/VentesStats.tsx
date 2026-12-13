import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import type { SiteStats, VentesStats as VentesStatsData } from '../../db/stats';
import { plural } from '../../db/validate';
import { chartColors, colors, fonts, fontSize, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { Carte } from './Carte';
import { Classement } from './Classement';
import { Jauge } from './Jauge';
import { ParMois } from './ParMois';
import { useDebiteurs, useVentesParMois, useVentesStats } from './queries';
import { statsStyles } from './styles';

/** What each site sold and collected, month by month, and who still owes us. */
export function VentesStats({ siteIdInitial }: { siteIdInitial?: number }) {
  const navigation = useNavigation();
  const ventes = useVentesStats();
  const debiteurs = useDebiteurs();
  const [siteChoisi, setSiteChoisi] = useState<number | null>(siteIdInitial ?? null);
  const sites = ventes.data?.sites ?? [];
  // null = every site; also when the chosen site was just deleted.
  const siteId = siteChoisi !== null && sites.some((site) => site.id === siteChoisi) ? siteChoisi : null;
  const mois = useVentesParMois(siteId);

  if (ventes.isPending || debiteurs.isPending) {
    return <Loading />;
  }
  const error = ventes.error ?? debiteurs.error ?? mois.error;

  return (
    <ScrollView
      contentContainerStyle={statsStyles.content}
      refreshControl={
        <RefreshControl
          refreshing={ventes.isRefetching || debiteurs.isRefetching || mois.isRefetching}
          onRefresh={() => {
            void ventes.refetch();
            void debiteurs.refetch();
            void mois.refetch();
          }}
          colors={[colors.primary]}
        />
      }
    >
      {error ? <ErrorText message={errorMessage(error)} /> : null}
      {ventes.data && sites.length > 0 ? (
        <>
          <TousLesSites total={ventes.data.total} />
          <Carte titre="Par site" sousTitre="Touchez un site pour voir ses ventes.">
            <Legende />
            {sites.map((site) => (
              <SiteLigne key={site.id} site={site} onPress={() => navigation.navigate('SiteDetail', { siteId: site.id })} />
            ))}
          </Carte>
          <Carte titre="Ventes par mois" sousTitre="Valeur vendue chaque mois, crédits compris.">
            {sites.length > 1 ? (
              <View style={statsStyles.chips}>
                <Chip label="Tous les sites" selected={siteId === null} onPress={() => setSiteChoisi(null)} />
                {sites.map((site) => (
                  <Chip key={site.id} label={site.nom} selected={site.id === siteId} onPress={() => setSiteChoisi(site.id)} />
                ))}
              </View>
            ) : null}
            {mois.data ? (
              <ParMois
                mois={mois.data.map((m) => m.mois)}
                series={[{ nom: 'Ventes', couleur: chartColors.entree, valeursMillimes: mois.data.map((m) => m.montantMillimes) }]}
                vide={siteId === null ? 'Aucune vente.' : 'Aucune vente sur ce site.'}
              />
            ) : null}
          </Carte>
        </>
      ) : error ? null : (
        <EmptyState
          icon="basket-outline"
          title="Aucun site de vente"
          message="Créez un site pour voir ses ventes."
          action={{ label: 'Créer un site', onPress: () => navigation.navigate('SiteForm', {}) }}
        />
      )}
      {debiteurs.data ? (
        <Carte titre="Qui nous doit le plus" sousTitre="Ventes à crédit et autres crédits « On nous doit » : ce qui reste à payer.">
          <Classement
            classement={debiteurs.data}
            couleur={chartColors.entree}
            compte={(nb) => plural(nb, 'crédit')}
            autres={(nb) => `Autres : ${nb} personnes`}
            vide="Personne ne nous doit rien."
            enRetard={(ligne) => ligne.enRetard}
          />
          {debiteurs.data.lignes.length > 0 ? (
            <>
              <View style={statsStyles.ligne}>
                <Text style={[statsStyles.ligneLabel, styles.gras]}>Créances</Text>
                <Text style={statsStyles.ligneValeur}>{formatDinars(debiteurs.data.totalMillimes)}</Text>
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
    </ScrollView>
  );
}

/** Total ventes first, then Total encaissé, then what is still owed — as on a site's screen. */
function TousLesSites({ total }: { total: VentesStatsData['total'] }) {
  return (
    <Carte titre="Tous les sites" sousTitre={total.nbVentes === 0 ? 'Aucune vente' : plural(total.nbVentes, 'vente')}>
      <View style={statsStyles.bloc}>
        <Text style={statsStyles.label}>Total ventes</Text>
        <Text style={statsStyles.grand}>{formatDinars(total.totalVentesMillimes)}</Text>
      </View>
      <View style={statsStyles.ligne}>
        <Text style={statsStyles.ligneLabel}>Total encaissé</Text>
        <Text style={statsStyles.ligneValeur}>{formatDinars(total.totalEncaisseMillimes)}</Text>
      </View>
      <View style={statsStyles.ligne}>
        <Text style={statsStyles.ligneLabel}>Reste à crédit</Text>
        <Text style={[statsStyles.ligneValeur, total.resteACreditMillimes > 0 && statsStyles.reste]}>
          {formatDinars(total.resteACreditMillimes)}
        </Text>
      </View>
    </Carte>
  );
}

function Legende() {
  return (
    <View style={styles.legende}>
      <View style={styles.cle}>
        <View style={[styles.pastille, { backgroundColor: chartColors.entree }]} />
        <Text style={styles.cleTexte}>Encaissé</Text>
      </View>
      <View style={styles.cle}>
        <View style={[styles.pastille, { backgroundColor: chartColors.entreeClair }]} />
        <Text style={styles.cleTexte}>Reste à crédit</Text>
      </View>
    </View>
  );
}

function SiteLigne({ site, onPress }: { site: SiteStats; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${site.nom} : total ventes ${formatDinars(site.totalVentesMillimes)}`}
      style={({ pressed }) => [styles.site, pressed && styles.pressed]}
    >
      <View style={styles.siteHaut}>
        <Text style={styles.siteNom}>{site.nom}</Text>
        <Text style={statsStyles.ligneValeur}>{formatDinars(site.totalVentesMillimes)}</Text>
        <MaterialCommunityIcons name="chevron-right" size={24} color={colors.textMuted} />
      </View>
      {site.nbVentes === 0 ? (
        <Text style={statsStyles.label}>Aucune vente</Text>
      ) : (
        <>
          <Jauge part={site.partEncaisse} />
          <View style={statsStyles.ligne}>
            <Text style={statsStyles.label}>Total encaissé</Text>
            <Text style={styles.petitMontant}>{formatDinars(site.totalEncaisseMillimes)}</Text>
          </View>
          <View style={statsStyles.ligne}>
            <Text style={statsStyles.label}>Reste à crédit</Text>
            <Text style={[styles.petitMontant, site.resteACreditMillimes > 0 && styles.resteTexte]}>
              {formatDinars(site.resteACreditMillimes)}
            </Text>
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gras: { fontFamily: fonts.bold, color: colors.text },
  legende: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  cle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pastille: { width: 14, height: 14, borderRadius: 3 },
  cleTexte: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.text },
  site: { gap: spacing.xs, paddingVertical: spacing.sm, minHeight: 52, borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { backgroundColor: colors.surfacePressed },
  siteHaut: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  siteNom: { fontFamily: fonts.bold, flex: 1, fontSize: fontSize.body, color: colors.text },
  petitMontant: { fontFamily: fonts.condensedBold, fontSize: fontSize.label, color: colors.text, fontVariant: ['tabular-nums'] },
  resteTexte: { color: colors.danger },
});
