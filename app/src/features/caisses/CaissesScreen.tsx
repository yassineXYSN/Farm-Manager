import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { PressableScale } from '../../components/PressableScale';
import { ScreenFooter } from '../../components/ScreenFooter';
import { totauxParGlobale, type CaisseResume, type TotalGlobale } from '../../db/caisses';
import { plural } from '../../db/validate';
import { bandFor, colors, fonts, radii, spacing, type } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { useCaisses } from './queries';

export function CaissesScreen() {
  const navigation = useNavigation();
  const caisses = useCaisses();
  const totaux = new Map(totauxParGlobale(caisses.data ?? []).map((total) => [total.id, total]));

  if (caisses.isPending) {
    return <Loading />;
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={caisses.data ?? []}
        keyExtractor={(caisse) => String(caisse.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={caisses.isRefetching} onRefresh={() => caisses.refetch()} colors={[colors.text]} progressBackgroundColor={colors.accent} />
        }
        ListHeaderComponent={caisses.isError ? <ErrorText message={errorMessage(caisses.error)} /> : null}
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          caisses.isError ? null : (
            <EmptyState
              icon="cash-register"
              title="Aucune caisse"
              message="Une caisse par activité : par exemple Céréales, Élevage ou Maraîchage. Ou reprenez celles de votre fichier Excel."
              action={{ label: 'Importer depuis Excel', icon: 'microsoft-excel', onPress: () => navigation.navigate('ImportExcel') }}
            />
          )
        }
        renderItem={({ item }) => (
          <CaisseCard caisse={item} total={totaux.get(item.id)} onPress={() => navigation.navigate('CaisseDetail', { caisseId: item.id })} />
        )}
      />
      <ScreenFooter>
        <BigButton icon="plus" label="Nouvelle caisse" onPress={() => navigation.navigate('CaisseForm', {})} />
      </ScreenFooter>
    </View>
  );
}

function CaisseCard({ caisse, total, onPress }: { caisse: CaisseResume; total?: TotalGlobale; onPress: () => void }) {
  const band = bandFor(caisse.id);
  return (
    <PressableScale
      onPress={onPress}
      scale={0.98}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.band, { backgroundColor: band.fill }]}>
        <Text style={[styles.nom, { color: band.on }]} numberOfLines={2}>
          {caisse.nom}
        </Text>
        <MaterialCommunityIcons name="arrow-right" size={22} color={band.on} />
      </View>
      <View style={styles.body}>
        <View style={styles.cardText}>
          {caisse.description ? (
            <Text style={styles.description} numberOfLines={1}>
              {caisse.description}
            </Text>
          ) : null}
          <Text style={styles.count}>
            {caisse.nbOperations === 0 ? 'Aucune opération' : plural(caisse.nbOperations, 'opération')}
          </Text>
        </View>
        <View style={styles.soldeBlock}>
          <Text style={styles.soldeLabel}>Solde</Text>
          <Amount millimes={caisse.soldeMillimes} kind="solde" style={styles.solde} />
        </View>
      </View>
      {total && total.nbCaisses > 0 ? (
        <View style={styles.totalLigne} accessible accessibilityLabel={`Total de ${caisse.nom} avec ses caisses rattachées`}>
          <Text style={styles.count}>
            Total avec {total.nbCaisses} {total.nbCaisses > 1 ? 'caisses rattachées' : 'caisse rattachée'}
          </Text>
          <Amount millimes={total.totalMillimes} kind="solde" style={styles.totalMontant} />
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.md, gap: spacing.md, flexGrow: 1 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  pressed: { backgroundColor: colors.surfacePressed },
  band: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    minHeight: 52,
  },
  nom: {
    flex: 1,
    fontFamily: fonts.condensedBold,
    fontSize: 23,
    lineHeight: 26,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  body: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.md - 2,
  },
  cardText: { flex: 1, gap: 2 },
  description: { ...type.label },
  count: { ...type.muted },
  totalLigne: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  totalMontant: { fontFamily: fonts.condensedBold, fontSize: 22, lineHeight: 26 },
  soldeBlock: { alignItems: 'flex-end' },
  soldeLabel: { ...type.caption },
  solde: { fontFamily: fonts.condensedHeavy, fontSize: 30, lineHeight: 34 },
});
