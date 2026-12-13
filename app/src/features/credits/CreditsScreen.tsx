import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { ListSeparator, surfaces } from '../../components/ui';
import type { CreditType } from '../../db/credits';
import { colors, fonts, radii, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { sideLabel } from './creditForm';
import { CreditRow } from './CreditRow';
import { totauxCredits } from './echeance';
import { useCredits, useOpenCredits } from './queries';

type Cote = 'tout' | CreditType;

const COTES: { value: Cote; label: string; color?: string }[] = [
  { value: 'tout', label: 'Tout' },
  { value: 'client', label: sideLabel('client'), color: colors.success },
  { value: 'fournisseur', label: sideLabel('fournisseur'), color: colors.danger },
];

/** Who owes us and whom we owe: every open credit, the soonest due first. */
export function CreditsScreen() {
  const navigation = useNavigation();
  const [cote, setCote] = useState<Cote>('tout');
  const [soldes, setSoldes] = useState(false);
  const filter = useMemo(() => ({ type: cote === 'tout' ? undefined : cote, includeSoldes: soldes }), [cote, soldes]);
  const credits = useCredits(filter);
  // The totals always cover both ways, whatever the list shows.
  const ouverts = useOpenCredits();
  const today = todayIso();

  const openCredit = useCallback((creditId: number) => navigation.navigate('CreditDetail', { creditId }), [navigation]);

  if (credits.isPending || ouverts.isPending) {
    return <Loading />;
  }
  const error = credits.error ?? ouverts.error;

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={credits.data ?? []}
        keyExtractor={(credit) => String(credit.id)}
        renderItem={({ item }) => <CreditRow item={item} today={today} onPress={openCredit} />}
        ItemSeparatorComponent={ListSeparator}
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            {ouverts.data ? <TotalsCard {...totauxCredits(ouverts.data)} /> : null}
            <SegmentedSwitch options={COTES} value={cote} onChange={setCote} />
            <View style={styles.chips}>
              <Chip
                icon={soldes ? 'check' : 'eye-outline'}
                label="Afficher les soldés"
                selected={soldes}
                onPress={() => setSoldes((shown) => !shown)}
              />
            </View>
            {error ? <ErrorText message={errorMessage(error)} /> : null}
          </View>
        }
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          error ? null : cote !== 'tout' ? (
            <EmptyState
              icon="handshake-outline"
              title="Aucun crédit avec ce choix"
              message={
                soldes
                  ? 'Choisissez « Tout » pour voir l’autre côté.'
                  : 'Choisissez « Tout » pour voir l’autre côté, ou « Afficher les soldés » pour les crédits déjà payés.'
              }
            />
          ) : (
            <EmptyState
              icon="handshake-outline"
              title={soldes ? 'Aucun crédit' : 'Aucun crédit en cours'}
              message="Les ventes et achats à crédit apparaissent ici. Pour un autre crédit (une avance, un prêt…), touchez « Nouveau crédit »."
            />
          )
        }
        contentContainerStyle={surfaces.listContent}
        refreshControl={
          <RefreshControl
            refreshing={credits.isRefetching || ouverts.isRefetching}
            onRefresh={() => {
              void credits.refetch();
              void ouverts.refetch();
            }}
            colors={[colors.text]}
            progressBackgroundColor={colors.accent}
          />
        }
      />
      <ScreenFooter>
        <BigButton icon="plus" label="Nouveau crédit" onPress={() => navigation.navigate('CreditForm', {})} />
      </ScreenFooter>
    </View>
  );
}

function TotalsCard({ onNousDoitMillimes, nousDevonsMillimes }: { onNousDoitMillimes: number; nousDevonsMillimes: number }) {
  return (
    <View style={styles.card}>
      <Cote label={sideLabel('client')} icon="arrow-bottom-left" color={colors.success} millimes={onNousDoitMillimes} />
      <View style={styles.divider} />
      <Cote label={sideLabel('fournisseur')} icon="arrow-top-right" color={colors.danger} millimes={nousDevonsMillimes} />
    </View>
  );
}

function Cote({
  label,
  icon,
  color,
  millimes,
}: {
  label: string;
  icon: 'arrow-bottom-left' | 'arrow-top-right';
  color: string;
  millimes: number;
}) {
  return (
    <View style={styles.col}>
      <View style={styles.colHead}>
        <View style={[styles.dot, { backgroundColor: color }]}>
          <MaterialCommunityIcons name={icon} size={15} color={colors.onPrimary} />
        </View>
        <Text style={styles.colLabel}>{label}</Text>
      </View>
      <Text style={[styles.total, { color }]} adjustsFontSizeToFit numberOfLines={1}>
        {formatDinars(millimes)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: {
    flexDirection: 'row',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  divider: { width: 1, backgroundColor: colors.border },
  col: { flex: 1, gap: 6 },
  colHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  colLabel: { ...type.label, fontFamily: fonts.semibold, flexShrink: 1 },
  total: { fontFamily: fonts.condensedHeavy, fontSize: 30, lineHeight: 34, fontVariant: ['tabular-nums'] },
});
