import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import type { CaisseStats } from '../../db/stats';
import { plural } from '../../db/validate';
import { chartColors, colors } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { Carte } from './Carte';
import { Classement } from './Classement';
import { ParMois } from './ParMois';
import { useCaisseStats, useResumeCaisses } from './queries';
import { statsStyles as styles } from './styles';

/** One caisse at a time: its solde, where its money went by rubrique, month by month. */
export function CaissesStats({ caisseIdInitial }: { caisseIdInitial?: number }) {
  const navigation = useNavigation();
  const resume = useResumeCaisses();
  const [choisie, setChoisie] = useState(caisseIdInitial);
  const caisses = resume.data?.caisses ?? [];
  // The caisse asked for, else the first — also when the chosen one was just deleted.
  const caisseId = caisses.some((caisse) => caisse.id === choisie) ? choisie : caisses[0]?.id;
  const stats = useCaisseStats(caisseId);

  if (resume.isPending) {
    return <Loading />;
  }
  const error = resume.error ?? stats.error;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={resume.isRefetching || stats.isRefetching}
          onRefresh={() => {
            void resume.refetch();
            void stats.refetch();
          }}
          colors={[colors.primary]}
        />
      }
    >
      {error ? <ErrorText message={errorMessage(error)} /> : null}
      {caisses.length === 0 ? (
        error ? null : (
          <EmptyState
            icon="cash-register"
            title="Aucune caisse"
            message="Créez une caisse pour voir ses statistiques."
            action={{ label: 'Créer une caisse', onPress: () => navigation.navigate('CaisseForm', {}) }}
          />
        )
      ) : (
        <>
          {caisses.length > 1 ? (
            <View style={styles.chips}>
              {caisses.map((caisse) => (
                <Chip
                  key={caisse.id}
                  label={caisse.nom}
                  selected={caisse.id === caisseId}
                  onPress={() => setChoisie(caisse.id)}
                />
              ))}
            </View>
          ) : null}
          {stats.data ? <CaisseCartes stats={stats.data} /> : <ActivityIndicator color={colors.primary} />}
        </>
      )}
    </ScrollView>
  );
}

function CaisseCartes({ stats }: { stats: CaisseStats }) {
  const { caisse } = stats;
  return (
    <>
      <Carte titre={caisse.nom}>
        <View style={styles.bloc}>
          <Text style={styles.label}>Solde</Text>
          <Amount millimes={caisse.soldeMillimes} kind="solde" style={styles.grand} />
        </View>
        <View style={styles.ligne}>
          <Text style={styles.ligneLabel}>Entrées</Text>
          <Text style={styles.ligneValeur}>{formatDinars(caisse.totalEntreesMillimes)}</Text>
        </View>
        <View style={styles.ligne}>
          <Text style={styles.ligneLabel}>Dépenses</Text>
          <Text style={styles.ligneValeur}>{formatDinars(caisse.totalDepensesMillimes)}</Text>
        </View>
        <Text style={styles.label}>
          {caisse.nbOperations === 0 ? 'Aucune opération' : plural(caisse.nbOperations, 'opération')}
        </Text>
      </Carte>
      <Carte titre="Dépenses par rubrique" sousTitre="Toutes les dépenses de la caisse, la plus grosse rubrique en premier.">
        <Classement
          classement={stats.rubriques}
          couleur={chartColors.depense}
          sansNom="Sans rubrique"
          compte={(nb) => plural(nb, 'opération')}
          autres={(nb) => `Autres : ${nb} rubriques`}
          vide="Aucune dépense dans cette caisse."
        />
      </Carte>
      <Carte titre="Par mois">
        <ParMois
          mois={stats.mois.map((m) => m.mois)}
          series={[
            { nom: 'Entrées', couleur: chartColors.entree, valeursMillimes: stats.mois.map((m) => m.entreesMillimes) },
            { nom: 'Dépenses', couleur: chartColors.depense, valeursMillimes: stats.mois.map((m) => m.depensesMillimes) },
          ]}
          vide="Aucune opération dans cette caisse."
        />
      </Carte>
    </>
  );
}
