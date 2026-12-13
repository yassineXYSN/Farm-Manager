import { useNavigation } from '@react-navigation/native';
import { useCallback, useLayoutEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { ListSeparator, StatLine, surfaces } from '../../components/ui';
import type { SourceAppro, SourceTotals } from '../../db/approvisionnement';
import { plural } from '../../db/validate';
import { colors, radii, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { errorMessage } from '../../utils/errors';
import { SOURCES } from './approForm';
import { ApproRow } from './ApproRow';
import { useApprovisionnements, useSourceTotals } from './queries';

export function ApprovisionnementScreen() {
  const navigation = useNavigation();
  const [source, setSource] = useState<SourceAppro>('interne');
  const rows = useApprovisionnements(source);
  const totals = useSourceTotals(source);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderIconButton icon="microsoft-excel" label="Importer depuis Excel" onPress={() => navigation.navigate('ImportAppro')} />
      ),
    });
  }, [navigation]);

  const openAchat = useCallback(
    (approId: number) => navigation.navigate('ApproForm', { source, approId }),
    [navigation, source],
  );

  if (rows.isPending || totals.isPending) {
    return <Loading />;
  }
  const error = rows.error ?? totals.error;

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={rows.data ?? []}
        keyExtractor={(row) => String(row.id)}
        renderItem={({ item }) => <ApproRow item={item} onPress={openAchat} />}
        ItemSeparatorComponent={ListSeparator}
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            <SegmentedSwitch options={SOURCES} value={source} onChange={setSource} />
            {totals.data ? <TotalsCard totals={totals.data} /> : null}
            {error ? <ErrorText message={errorMessage(error)} /> : null}
          </View>
        }
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          error ? null : (
            <EmptyState
              icon="truck-delivery-outline"
              title="Aucun approvisionnement"
              message="Ajoutez le premier avec « Nouvel approvisionnement »."
            />
          )
        }
        contentContainerStyle={surfaces.listContent}
        refreshControl={
          <RefreshControl
            refreshing={rows.isRefetching || totals.isRefetching}
            onRefresh={() => {
              void rows.refetch();
              void totals.refetch();
            }}
            colors={[colors.text]}
            progressBackgroundColor={colors.accent}
          />
        }
      />
      <ScreenFooter>
        <BigButton
          icon="plus"
          label="Nouvel approvisionnement"
          onPress={() => navigation.navigate('ApproForm', { source })}
        />
      </ScreenFooter>
    </View>
  );
}

function TotalsCard({ totals }: { totals: SourceTotals }) {
  const reste = totals.resteACreditMillimes;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={type.caption}>Total achats</Text>
        <Text style={type.caption}>{totals.nbAchats === 0 ? 'Aucun achat' : plural(totals.nbAchats, 'achat')}</Text>
      </View>
      <Text style={styles.total}>{formatDinars(totals.totalMillimes)}</Text>
      <View style={styles.lines}>
        <StatLine
          label="Reste à payer"
          value={formatDinars(reste)}
          valueStyle={reste > 0 ? { color: colors.danger } : undefined}
        />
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
    padding: spacing.md,
    gap: spacing.xs,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between' },
  total: { ...type.display, fontVariant: ['tabular-nums'] },
  lines: { paddingTop: spacing.sm + 2, marginTop: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
});
