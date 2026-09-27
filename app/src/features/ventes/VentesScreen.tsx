import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { plural } from '../../db/validate';
import type { SiteResume } from '../../db/ventes';
import { colors, fontSize, radius, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { useSites } from './queries';

export function VentesScreen() {
  const navigation = useNavigation();
  const sites = useSites();

  if (sites.isPending) {
    return <Loading />;
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={sites.data ?? []}
        keyExtractor={(site) => String(site.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={sites.isRefetching} onRefresh={() => sites.refetch()} colors={[colors.primary]} />
        }
        ListHeaderComponent={sites.isError ? <ErrorText message={errorMessage(sites.error)} /> : null}
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          sites.isError ? null : (
            <EmptyState
              icon="fruit-grapes-outline"
              title="Aucun site de vente"
              message="Créez votre premier site, par exemple Mehrine ou Borj Touta."
            />
          )
        }
        renderItem={({ item }) => (
          <SiteCard site={item} onPress={() => navigation.navigate('SiteDetail', { siteId: item.id })} />
        )}
      />
      <ScreenFooter>
        <BigButton icon="plus" label="Nouveau site" onPress={() => navigation.navigate('SiteForm', {})} />
      </ScreenFooter>
    </View>
  );
}

function SiteCard({ site, onPress }: { site: SiteResume; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.cardText}>
        <Text style={styles.nom}>{site.nom}</Text>
        <Text style={styles.muted}>{site.nbVentes === 0 ? 'Aucune vente' : plural(site.nbVentes, 'vente')}</Text>
        {site.resteACreditMillimes > 0 ? (
          <Text style={styles.credit}>Crédit en cours : {formatDinars(site.resteACreditMillimes)}</Text>
        ) : null}
      </View>
      <View style={styles.totalBlock}>
        <Text style={styles.totalLabel}>Total ventes</Text>
        <Text style={styles.total}>{formatDinars(site.totalVentesMillimes)}</Text>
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
  muted: { fontSize: fontSize.label, color: colors.textMuted },
  credit: { fontSize: fontSize.label, fontWeight: '600', color: colors.danger },
  totalBlock: { alignItems: 'flex-end' },
  totalLabel: { fontSize: 13, color: colors.textMuted },
  total: { fontSize: fontSize.body, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
});
