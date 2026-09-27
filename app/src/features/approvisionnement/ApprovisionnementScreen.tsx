import { useNavigation } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import type { SourceAppro, SourceTotals } from '../../db/approvisionnement';
import { plural } from '../../db/validate';
import { colors, fontSize, radius, spacing } from '../../theme';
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

  const openAchat = useCallback(
    (approId: number) => navigation.navigate('ApproForm', { source, approId }),
    [navigation, source],
  );

  if (rows.isPending || totals.isPending) {
    return <Loading />;
  }
  const error = rows.error ?? totals.error;

  return (
    <View style={styles.screen}>
      <FlatList
        data={rows.data ?? []}
        keyExtractor={(row) => String(row.id)}
        renderItem={({ item }) => <ApproRow item={item} onPress={openAchat} />}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View style={styles.header}>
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
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={rows.isRefetching || totals.isRefetching}
            onRefresh={() => {
              void rows.refetch();
              void totals.refetch();
            }}
            colors={[colors.primary]}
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
      <Text style={styles.label}>Total achats</Text>
      <Text style={styles.total}>{formatDinars(totals.totalMillimes)}</Text>
      <View style={styles.cardLine}>
        <Text style={styles.lineLabel}>Reste à payer</Text>
        <Text style={[styles.lineValue, reste > 0 && styles.reste]}>{formatDinars(reste)}</Text>
      </View>
      <Text style={styles.count}>{totals.nbAchats === 0 ? 'Aucun achat' : plural(totals.nbAchats, 'achat')}</Text>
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
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.xs,
  },
  label: { fontSize: fontSize.label, color: colors.textMuted },
  total: { fontSize: fontSize.heading, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  cardLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  lineLabel: { fontSize: fontSize.body, color: colors.textMuted },
  lineValue: { fontSize: fontSize.body, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  reste: { color: colors.danger },
  count: { fontSize: fontSize.label, color: colors.textMuted },
  separator: { height: 1, backgroundColor: colors.border },
});
