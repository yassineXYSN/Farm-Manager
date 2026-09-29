import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import type { CaisseResume } from '../../db/caisses';
import { plural } from '../../db/validate';
import { colors, fontSize, radius, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { useCaisses } from './queries';

export function CaissesScreen() {
  const navigation = useNavigation();
  const caisses = useCaisses();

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
          <RefreshControl refreshing={caisses.isRefetching} onRefresh={() => caisses.refetch()} colors={[colors.primary]} />
        }
        ListHeaderComponent={caisses.isError ? <ErrorText message={errorMessage(caisses.error)} /> : null}
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          caisses.isError ? null : (
            <EmptyState
              icon="cash-register"
              title="Aucune caisse"
              message="Créez votre première caisse, par exemple Céréales ou Vignes, ou reprenez celles de votre fichier Excel."
              action={{ label: 'Importer depuis Excel', icon: 'microsoft-excel', onPress: () => navigation.navigate('ImportExcel') }}
            />
          )
        }
        renderItem={({ item }) => (
          <CaisseCard caisse={item} onPress={() => navigation.navigate('CaisseDetail', { caisseId: item.id })} />
        )}
      />
      <ScreenFooter>
        <BigButton icon="plus" label="Nouvelle caisse" onPress={() => navigation.navigate('CaisseForm', {})} />
      </ScreenFooter>
    </View>
  );
}

function CaisseCard({ caisse, onPress }: { caisse: CaisseResume; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardText}>
        <Text style={styles.nom}>{caisse.nom}</Text>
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
      <MaterialCommunityIcons name="chevron-right" size={28} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.md, gap: spacing.md, flexGrow: 1 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    minHeight: 88,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  cardText: { flex: 1, gap: 2 },
  nom: { fontSize: 20, fontWeight: '700', color: colors.text },
  description: { fontSize: fontSize.label, color: colors.textMuted },
  count: { fontSize: fontSize.label, color: colors.textMuted },
  soldeBlock: { alignItems: 'flex-end' },
  soldeLabel: { fontSize: 13, color: colors.textMuted },
  solde: { fontSize: fontSize.body },
});
