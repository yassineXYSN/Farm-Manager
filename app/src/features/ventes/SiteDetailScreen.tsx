import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { ListSeparator, StatLine, surfaces } from '../../components/ui';
import type { SiteTotals } from '../../db/ventes';
import type { RootStackParamList } from '../../navigation/types';
import { bandFor, colors, radii, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { useSite, useSiteTotals, useVentes } from './queries';
import { VenteRow } from './VenteRow';

type Props = NativeStackScreenProps<RootStackParamList, 'SiteDetail'>;

export function SiteDetailScreen({ navigation, route }: Props) {
  const { siteId } = route.params;
  const site = useSite(siteId);
  const totals = useSiteTotals(siteId);
  const rows = useVentes(siteId);
  const isFocused = useIsFocused();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: site.data?.nom ?? 'Site',
      headerRight: () => (
        <View style={surfaces.headerButtons}>
          <HeaderIconButton
            icon="chart-bar"
            label="Statistiques du site"
            onPress={() => navigation.navigate('Statistiques', { vue: 'ventes', siteId })}
          />
          <HeaderIconButton
            icon="pencil-outline"
            label="Modifier ou supprimer le site"
            onPress={() => navigation.navigate('SiteForm', { siteId })}
          />
        </View>
      ),
    });
  }, [navigation, site.data?.nom, siteId]);

  // Deleted from elsewhere while this screen was open underneath.
  useEffect(() => {
    if (isFocused && site.data === null) {
      navigation.popToTop();
    }
  }, [isFocused, site.data, navigation]);

  const openVente = useCallback(
    (venteId: number) => navigation.navigate('VenteForm', { siteId, venteId }),
    [navigation, siteId],
  );

  if (totals.isPending || rows.isPending) {
    return <Loading />;
  }

  const error = site.error ?? totals.error ?? rows.error;

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={rows.data ?? []}
        keyExtractor={(row) => String(row.id)}
        renderItem={({ item }) => <VenteRow item={item} onPress={openVente} />}
        ItemSeparatorComponent={ListSeparator}
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            {totals.data ? <TotalsCard siteId={siteId} totals={totals.data} /> : null}
            {error ? <ErrorText message={errorMessage(error)} /> : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState icon="basket-outline" title="Aucune vente" message="Ajoutez la première avec « Nouvelle vente »." />
        }
        contentContainerStyle={surfaces.listContent}
        refreshControl={
          <RefreshControl
            refreshing={rows.isRefetching || totals.isRefetching}
            onRefresh={() => {
              void totals.refetch();
              void rows.refetch();
            }}
            colors={[colors.text]}
            progressBackgroundColor={colors.accent}
          />
        }
      />
      <ScreenFooter>
        <BigButton icon="plus" label="Nouvelle vente" onPress={() => navigation.navigate('VenteForm', { siteId })} />
      </ScreenFooter>
    </View>
  );
}

/** Total ventes first, then Total encaissé, then what is still owed (Phase 1 decision). */
function TotalsCard({ siteId, totals }: { siteId: number; totals: SiteTotals }) {
  const reste = totals.resteACreditMillimes;
  const band = bandFor(siteId);
  return (
    <View style={styles.card}>
      <View style={[styles.band, { backgroundColor: band.fill }]}>
        <Text style={[type.section, { color: band.on }]}>Total ventes</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.totalVentes}>{formatDinars(totals.totalVentesMillimes)}</Text>
        <View style={styles.lines}>
          <StatLine label="Total encaissé" value={formatDinars(totals.totalEncaisseMillimes)} />
          <StatLine
            label="Reste à crédit"
            value={formatDinars(reste)}
            valueStyle={reste > 0 ? { color: colors.warning } : undefined}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  band: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  body: { padding: spacing.md, paddingTop: spacing.sm + 4, gap: spacing.md },
  totalVentes: { ...type.display, color: colors.success, fontVariant: ['tabular-nums'] },
  lines: { gap: spacing.xs, paddingTop: spacing.sm + 2, borderTopWidth: 1, borderTopColor: colors.border },
});
