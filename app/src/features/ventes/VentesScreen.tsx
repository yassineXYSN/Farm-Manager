import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { PressableScale } from '../../components/PressableScale';
import { Tag } from '../../components/ui';
import { ScreenFooter } from '../../components/ScreenFooter';
import { plural } from '../../db/validate';
import type { SiteResume } from '../../db/ventes';
import { bandFor, colors, fonts, radii, spacing, type } from '../../theme';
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
          <RefreshControl refreshing={sites.isRefetching} onRefresh={() => sites.refetch()} colors={[colors.text]} progressBackgroundColor={colors.accent} />
        }
        ListHeaderComponent={sites.isError ? <ErrorText message={errorMessage(sites.error)} /> : null}
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          sites.isError ? null : (
            <EmptyState
              icon="basket-outline"
              title="Aucun site de vente"
              message="Un site par lieu ou débouché de vente : un marché, une parcelle, un acheteur régulier…"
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
  const band = bandFor(site.id);
  return (
    <PressableScale
      onPress={onPress}
      scale={0.98}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.band, { backgroundColor: band.fill }]}>
        <Text style={[styles.nom, { color: band.on }]} numberOfLines={2}>
          {site.nom}
        </Text>
        <MaterialCommunityIcons name="arrow-right" size={22} color={band.on} />
      </View>
      <View style={styles.body}>
        <View style={styles.cardText}>
          <Text style={type.muted}>{site.nbVentes === 0 ? 'Aucune vente' : plural(site.nbVentes, 'vente')}</Text>
          {site.resteACreditMillimes > 0 ? (
            <Tag tone="warning" icon="clock-outline" label={`Crédit en cours : ${formatDinars(site.resteACreditMillimes)}`} />
          ) : null}
        </View>
        <View style={styles.totalBlock}>
          <Text style={type.caption}>Total ventes</Text>
          <Text style={styles.total}>{formatDinars(site.totalVentesMillimes)}</Text>
        </View>
      </View>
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
  cardText: { flex: 1, gap: 6 },
  totalBlock: { alignItems: 'flex-end' },
  total: { fontFamily: fonts.condensedHeavy, fontSize: 30, lineHeight: 34, color: colors.success, fontVariant: ['tabular-nums'] },
});
