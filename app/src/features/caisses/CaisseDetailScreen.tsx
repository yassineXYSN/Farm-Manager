import { MaterialCommunityIcons } from '@expo/vector-icons';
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
import { ListSeparator, surfaces } from '../../components/ui';
import type { CaisseResume } from '../../db/caisses';
import type { TransactionAvecSolde, TransactionFilter } from '../../db/transactions';
import { plural } from '../../db/validate';
import type { RootStackParamList } from '../../navigation/types';
import { bandFor, colors, fonts, radii, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr, todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { entreesPermises } from './ChampsOperation';
import { useCaisse, useCaisses, useRubriques, useTransactions } from './queries';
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
  const caisses = useCaisses();
  const rows = useTransactions(caisseId, filter);
  const rubriques = useRubriques(caisseId);
  const isFocused = useIsFocused();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: caisse.data?.nom ?? 'Caisse',
      headerRight: () => (
        <View style={surfaces.headerButtons}>
          {caisse.data?.globale ? (
            <HeaderIconButton icon="scale-balance" label="Bilan de la caisse globale" onPress={() => navigation.navigate('BilanGlobal', { caisseId })} />
          ) : null}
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
  }, [navigation, caisse.data?.nom, caisse.data?.globale, caisseId]);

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

  // A payment's dépense opens its payment: it changes with that only.
  const openEntry = useCallback(
    (entry: TransactionAvecSolde) =>
      entry.versementId !== null && entry.versementEmployeId !== null
        ? navigation.navigate('VersementForm', { employeId: entry.versementEmployeId, versementId: entry.versementId })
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
  // Only the global caisse takes entrées (R28): the others note dépenses.
  const ajouter = entreesPermises(caisseId, caisses.data ?? []) ? 'Nouvelle opération' : 'Ajouter une dépense';
  const data = rows.data ?? [];

  const header = (
    <View style={surfaces.listHeader}>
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
    <View style={surfaces.screen}>
      <FlatList
        data={data}
        keyExtractor={(row) => String(row.id)}
        renderItem={({ item }) => <TransactionRow item={item} onPress={openEntry} />}
        ItemSeparatorComponent={ListSeparator}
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
              message={`Ajoutez la première avec « ${ajouter} ».`}
            />
          )
        }
        contentContainerStyle={surfaces.listContent}
        refreshControl={
          <RefreshControl
            refreshing={rows.isRefetching || caisse.isRefetching}
            onRefresh={() => {
              void caisse.refetch();
              void rows.refetch();
            }}
            colors={[colors.text]}
            progressBackgroundColor={colors.accent}
          />
        }
      />
      <ScreenFooter>
        <BigButton
          icon="plus"
          label={ajouter}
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
  const band = bandFor(caisse.id);
  return (
    <View style={styles.soldeCard}>
      <View style={[styles.soldeBand, { backgroundColor: band.fill }]}>
        <Text style={[styles.soldeLabel, { color: band.on }]}>Solde actuel</Text>
        {caisse.description ? (
          <Text style={[styles.description, { color: band.on }]} numberOfLines={1}>
            {caisse.description}
          </Text>
        ) : null}
      </View>
      <View style={styles.soldeBody}>
        <Amount millimes={caisse.soldeMillimes} kind="solde" style={styles.solde} />
        <View style={styles.flux}>
          <View style={styles.fluxCol}>
            <Text style={type.caption}>Entrées</Text>
            <Text style={[styles.fluxMontant, { color: colors.success }]}>+{formatDinars(caisse.totalEntreesMillimes)}</Text>
          </View>
          <View style={styles.fluxDivider} />
          <View style={styles.fluxCol}>
            <Text style={type.caption}>Dépenses</Text>
            <Text style={[styles.fluxMontant, { color: colors.danger }]}>−{formatDinars(caisse.totalDepensesMillimes)}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function FilterTotals({ rows }: { rows: { entreeMillimes: number; depenseMillimes: number }[] }) {
  const { entreesMillimes, depensesMillimes } = sumTransactions(rows);
  return (
    <View style={styles.filterTotals}>
      <MaterialCommunityIcons name="filter-variant" size={18} color={colors.text} />
      <Text style={styles.filterTotalsText}>
        {rows.length === 0 ? 'Aucune opération' : plural(rows.length, 'opération')} · Entrées : {formatDinars(entreesMillimes)}{' '}
        · Dépenses : {formatDinars(depensesMillimes)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  soldeCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  soldeBand: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: 2 },
  soldeLabel: { ...type.section, color: undefined },
  description: { ...type.label, color: undefined },
  soldeBody: { padding: spacing.md, paddingTop: spacing.sm + 4, gap: spacing.md },
  solde: { ...type.display },
  flux: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.sm + 2, borderTopWidth: 1, borderTopColor: colors.border },
  fluxCol: { flex: 1, gap: 2 },
  fluxDivider: { width: 1, backgroundColor: colors.border },
  fluxMontant: { ...type.amount },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  filterTotals: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.sm + 4,
    borderRadius: radii.md,
    backgroundColor: colors.selected,
  },
  filterTotalsText: { ...type.label, fontFamily: fonts.semibold, flex: 1 },
});
