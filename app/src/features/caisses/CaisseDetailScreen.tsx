import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Amount } from '../../components/Amount';
import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { DatePickerDialog } from '../../components/DatePickerDialog';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import type { CaisseResume } from '../../db/caisses';
import type { TransactionAvecSolde, TransactionFilter } from '../../db/transactions';
import { plural } from '../../db/validate';
import type { RootStackParamList } from '../../navigation/types';
import { colors, fontSize, radius, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr, todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { useCaisse, useRubriques, useTransactions } from './queries';
import { RubriquePicker } from './RubriquePicker';
import { TransactionRow } from './TransactionRow';
import { dropMissingRubriqueFilter, isFilterActive, sumTransactions } from './transactionForm';

type Props = NativeStackScreenProps<RootStackParamList, 'CaisseDetail'>;

type OpenPicker = 'rubrique' | 'from' | 'to' | null;

export function CaisseDetailScreen({ navigation, route }: Props) {
  const { caisseId } = route.params;
  const [filter, setFilter] = useState<TransactionFilter>({});
  const [picker, setPicker] = useState<OpenPicker>(null);
  const caisse = useCaisse(caisseId);
  const rows = useTransactions(caisseId, filter);
  const rubriques = useRubriques(caisseId);
  const isFocused = useIsFocused();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: caisse.data?.nom ?? 'Caisse',
      headerRight: () => (
        <View style={styles.headerButtons}>
          <HeaderIconButton
            icon="chart-bar"
            label="Statistiques de la caisse"
            onPress={() => navigation.navigate('Statistiques', { vue: 'caisses', caisseId })}
          />
          <HeaderIconButton
            icon="pencil-outline"
            label="Modifier ou supprimer la caisse"
            onPress={() => navigation.navigate('CaisseForm', { caisseId })}
          />
        </View>
      ),
    });
  }, [navigation, caisse.data?.nom, caisseId]);

  // The filtered rubrique may be deleted or merged away from the Rubriques screen.
  useEffect(() => {
    if (rubriques.data) {
      const current = rubriques.data;
      setFilter((filter) => dropMissingRubriqueFilter(filter, current));
    }
  }, [rubriques.data]);

  // Deleted from elsewhere while this screen was open underneath.
  useEffect(() => {
    if (isFocused && caisse.data === null) {
      navigation.popToTop();
    }
  }, [isFocused, caisse.data, navigation]);

  // A purchase's dépense opens its purchase: it changes with the purchase only.
  const openEntry = useCallback(
    (entry: TransactionAvecSolde) =>
      entry.approvisionnementId !== null
        ? navigation.navigate('ApproForm', { source: 'interne', approId: entry.approvisionnementId })
        : navigation.navigate('TransactionForm', { caisseId, transactionId: entry.id }),
    [navigation, caisseId],
  );

  if (caisse.isPending || rows.isPending) {
    return <Loading />;
  }

  const filtering = isFilterActive(filter);
  const rubriqueLabel =
    filter.rubriqueId === undefined
      ? 'Toutes les rubriques'
      : filter.rubriqueId === null
        ? 'Sans rubrique'
        : (rubriques.data?.find((r) => r.id === filter.rubriqueId)?.nom ?? 'Rubrique');
  const today = todayIso();
  const data = rows.data ?? [];

  const header = (
    <View style={styles.header}>
      {caisse.data ? <SoldeCard caisse={caisse.data} /> : null}
      {caisse.isError || rows.isError ? <ErrorText message={errorMessage(caisse.error ?? rows.error)} /> : null}
      <View style={styles.filters}>
        <Chip
          icon="tag-outline"
          label={rubriqueLabel}
          selected={filter.rubriqueId !== undefined}
          onPress={() => setPicker('rubrique')}
          accessibilityLabel={`Filtrer par rubrique : ${rubriqueLabel}`}
        />
        <Chip
          icon="calendar-start"
          label={filter.from ? `Du ${formatDateFr(filter.from)}` : 'Du…'}
          selected={Boolean(filter.from)}
          onPress={() => setPicker('from')}
          accessibilityLabel="Filtrer à partir d'une date"
        />
        <Chip
          icon="calendar-end"
          label={filter.to ? `Au ${formatDateFr(filter.to)}` : 'Au…'}
          selected={Boolean(filter.to)}
          onPress={() => setPicker('to')}
          accessibilityLabel="Filtrer jusqu'à une date"
        />
        {filtering ? <Chip icon="close" label="Effacer" onPress={() => setFilter({})} /> : null}
      </View>
      {filtering ? <FilterTotals rows={data} /> : null}
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={data}
        keyExtractor={(row) => String(row.id)}
        renderItem={({ item }) => <TransactionRow item={item} onPress={openEntry} />}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        ListEmptyComponent={
          filtering ? (
            <EmptyState
              icon="filter-remove-outline"
              title="Aucune opération pour ce filtre"
              message="Changez de rubrique ou de dates, ou touchez « Effacer » pour tout revoir."
            />
          ) : (
            <EmptyState
              icon="format-list-bulleted"
              title="Aucune opération"
              message="Ajoutez la première avec « Nouvelle opération »."
            />
          )
        }
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={rows.isRefetching || caisse.isRefetching}
            onRefresh={() => {
              void caisse.refetch();
              void rows.refetch();
            }}
            colors={[colors.primary]}
          />
        }
      />
      <ScreenFooter>
        <BigButton
          icon="plus"
          label="Nouvelle opération"
          onPress={() => navigation.navigate('TransactionForm', { caisseId })}
        />
      </ScreenFooter>

      <RubriquePicker
        visible={picker === 'rubrique'}
        title="Filtrer par rubrique"
        mode="filter"
        rubriques={rubriques.data ?? []}
        selected={filter.rubriqueId}
        onSelect={(rubriqueId) => {
          setFilter((current) => ({ ...current, rubriqueId }));
          setPicker(null);
        }}
        onClose={() => setPicker(null)}
      />
      {/* Each bound limits the other, so "Du" can never be after "Au". */}
      <DatePickerDialog
        visible={picker === 'from'}
        value={filter.from ?? (filter.to && filter.to < today ? filter.to : today)}
        maximumDate={filter.to}
        onPick={(from) => setFilter((current) => ({ ...current, from }))}
        onClose={() => setPicker(null)}
      />
      <DatePickerDialog
        visible={picker === 'to'}
        value={filter.to ?? (filter.from && filter.from > today ? filter.from : today)}
        minimumDate={filter.from}
        onPick={(to) => setFilter((current) => ({ ...current, to }))}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

function SoldeCard({ caisse }: { caisse: CaisseResume }) {
  return (
    <View style={styles.soldeCard}>
      <Text style={styles.soldeLabel}>Solde actuel</Text>
      <Amount millimes={caisse.soldeMillimes} kind="solde" style={styles.solde} />
      <Text style={styles.totals}>
        Entrées : {formatDinars(caisse.totalEntreesMillimes)} · Dépenses : {formatDinars(caisse.totalDepensesMillimes)}
      </Text>
    </View>
  );
}

function FilterTotals({ rows }: { rows: { entreeMillimes: number; depenseMillimes: number }[] }) {
  const { entreesMillimes, depensesMillimes } = sumTransactions(rows);
  return (
    <Text style={styles.filterTotals}>
      {rows.length === 0 ? 'Aucune opération' : plural(rows.length, 'opération')} · Entrées : {formatDinars(entreesMillimes)}{' '}
      · Dépenses : {formatDinars(depensesMillimes)}
    </Text>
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
  soldeCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: spacing.md,
    gap: spacing.xs,
  },
  soldeLabel: { fontSize: fontSize.label, color: colors.textMuted },
  solde: { fontSize: fontSize.heading },
  totals: { fontSize: fontSize.label, color: colors.textMuted },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  filterTotals: { fontSize: fontSize.label, fontWeight: '600', color: colors.text, lineHeight: 21 },
  separator: { height: 1, backgroundColor: colors.border },
});
