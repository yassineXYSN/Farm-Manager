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
import type { SiteTotals } from '../../db/ventes';
import type { RootStackParamList } from '../../navigation/types';
import { colors, fontSize, radius, spacing } from '../../theme';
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
        <View style={styles.headerButtons}>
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
    <View style={styles.screen}>
      <FlatList
        data={rows.data ?? []}
        keyExtractor={(row) => String(row.id)}
        renderItem={({ item }) => <VenteRow item={item} onPress={openVente} />}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View style={styles.header}>
            {totals.data ? <TotalsCard totals={totals.data} /> : null}
            {error ? <ErrorText message={errorMessage(error)} /> : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState icon="fruit-grapes-outline" title="Aucune vente" message="Ajoutez la première avec « Nouvelle vente »." />
        }
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={rows.isRefetching || totals.isRefetching}
            onRefresh={() => {
              void totals.refetch();
              void rows.refetch();
            }}
            colors={[colors.primary]}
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
function TotalsCard({ totals }: { totals: SiteTotals }) {
  const reste = totals.resteACreditMillimes;
  return (
    <View style={styles.card}>
      <Text style={styles.label}>Total ventes</Text>
      <Text style={styles.totalVentes}>{formatDinars(totals.totalVentesMillimes)}</Text>
      <View style={styles.cardLine}>
        <Text style={styles.lineLabel}>Total encaissé</Text>
        <Text style={styles.lineValue}>{formatDinars(totals.totalEncaisseMillimes)}</Text>
      </View>
      <View style={styles.cardLine}>
        <Text style={styles.lineLabel}>Reste à crédit</Text>
        <Text style={[styles.lineValue, reste > 0 && styles.reste]}>{formatDinars(reste)}</Text>
      </View>
    </View>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  listContent: { paddingBottom: spacing.md, flexGrow: 1 },
  header: { padding: spacing.md, gap: spacing.md },
  headerButtons: { flexDirection: 'row' },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.xs,
  },
  label: { fontSize: fontSize.label, color: colors.textMuted },
  totalVentes: { fontSize: fontSize.heading, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  cardLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  lineLabel: { fontSize: fontSize.body, color: colors.textMuted },
  lineValue: { fontSize: fontSize.body, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  reste: { color: colors.danger },
  separator: { height: 1, backgroundColor: colors.border },
});
