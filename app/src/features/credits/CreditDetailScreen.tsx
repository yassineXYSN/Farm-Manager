import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { memo, useCallback, useLayoutEffect } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { ScreenFooter } from '../../components/ScreenFooter';
import { ListSeparator, SectionTitle, surfaces, Tag } from '../../components/ui';
import type { Credit, Paiement } from '../../db/credits';
import type { RootStackParamList } from '../../navigation/types';
import { colors, radii, spacing, type } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr, todayIso } from '../../utils/dates';
import { sideLabel } from './creditForm';
import { echeanceLabel } from './echeance';
import { origineCredit, statutCreditLabel } from './messages';
import { useCredit } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'CreditDetail'>;

/** One credit: what is still owed, where it comes from, and every payment made on it. */
export function CreditDetailScreen({ navigation, route }: Props) {
  const { creditId } = route.params;
  const query = useCredit(creditId);
  const credit = query.data?.credit;
  const standalone = credit?.sourceType === null;

  useLayoutEffect(() => {
    navigation.setOptions({
      title: credit?.contrepartieNom ?? 'Crédit',
      // A credit from a sale or a purchase is changed from there.
      headerRight: standalone
        ? () => (
            <HeaderIconButton
              icon="pencil-outline"
              label="Modifier ou supprimer le crédit"
              onPress={() => navigation.navigate('CreditForm', { creditId })}
            />
          )
        : undefined,
    });
  }, [navigation, credit?.contrepartieNom, standalone, creditId]);

  const openPaiement = useCallback(
    (paiementId: number) => navigation.navigate('PaiementForm', { creditId, paiementId }),
    [navigation, creditId],
  );

  if (query.isPending) {
    return <Loading />;
  }
  if (!query.data) {
    return (
      <RecordUnavailable
        missingTitle="Ce crédit n'existe plus"
        missingMessage="Il a été supprimé, ou la vente ou l'achat dont il venait."
        error={query.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const { paiements } = query.data;
  const loaded = query.data.credit;

  const openSource = () => {
    if (loaded.sourceType === 'vente' && loaded.sourceId !== null && loaded.sourceSiteId !== null) {
      navigation.navigate('VenteForm', { siteId: loaded.sourceSiteId, venteId: loaded.sourceId });
    } else if (loaded.sourceType === 'approvisionnement' && loaded.sourceId !== null && loaded.sourceAppro !== null) {
      navigation.navigate('ApproForm', { source: loaded.sourceAppro, approId: loaded.sourceId });
    }
  };

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={[...paiements].reverse()}
        keyExtractor={(paiement) => String(paiement.id)}
        renderItem={({ item }) => <PaiementRow item={item} onPress={openPaiement} />}
        ItemSeparatorComponent={ListSeparator}
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            <CreditCard credit={loaded} onOpenSource={openSource} />
            <SectionTitle title={loaded.type === 'client' ? 'Paiements reçus' : 'Paiements faits'} />
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>Aucun paiement pour l'instant.</Text>}
        contentContainerStyle={surfaces.listContent}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[colors.text]} progressBackgroundColor={colors.accent} />
        }
      />
      {loaded.statut !== 'solde' ? (
        <ScreenFooter>
          <BigButton
            icon="cash-plus"
            label="Enregistrer un paiement"
            onPress={() => navigation.navigate('PaiementForm', { creditId })}
          />
        </ScreenFooter>
      ) : null}
    </View>
  );
}

function CreditCard({ credit, onOpenSource }: { credit: Credit; onOpenSource: () => void }) {
  const paye = credit.statut === 'solde';
  const echeance = credit.dateEcheance && !paye ? echeanceLabel(credit.dateEcheance, todayIso()) : null;
  const retard = echeance?.retard ?? false;
  const client = credit.type === 'client';
  const sideColor = client ? colors.success : colors.danger;
  const part = credit.montantTotalMillimes > 0 ? Math.min(1, credit.montantPayeMillimes / credit.montantTotalMillimes) : 0;
  return (
    <View style={styles.card}>
      <View style={[styles.band, { backgroundColor: sideColor }]}>
        <MaterialCommunityIcons name={client ? 'arrow-bottom-left' : 'arrow-top-right'} size={20} color={colors.onPrimary} />
        <Text style={styles.side}>{sideLabel(credit.type)}</Text>
      </View>
      <View style={styles.body}>
        {retard ? <Tag tone="danger" icon="alert-circle" label="En retard" /> : null}
        <View style={styles.resteBlock}>
          <Text style={type.caption}>Reste à payer</Text>
          <Text style={[styles.reste, retard && styles.danger]}>{formatDinars(credit.resteMillimes)}</Text>
        </View>
        {/* How much is already paid, as a filled bar; the figures are written just below. */}
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }}
        >
          <View style={[styles.fill, { width: `${part * 100}%` }]} />
        </View>
        <View style={styles.lines}>
          <Line label="Montant total" value={formatDinars(credit.montantTotalMillimes)} />
          <Line label="Déjà payé" value={formatDinars(credit.montantPayeMillimes)} />
          <Line label="Statut" value={statutCreditLabel(credit.statut)} />
          {credit.dateEcheance ? (
            <Line
              label="Échéance"
              value={echeance ? echeance.text : formatDateFr(credit.dateEcheance)}
              danger={retard}
            />
          ) : null}
          {credit.sourceType === null ? (
            <>
              <Line label="Motif" value={credit.motif ?? ''} />
              <Line label="Date" value={formatDateFr(credit.dateCreation)} />
            </>
          ) : null}
        </View>
        {credit.sourceType !== null ? (
          <View style={styles.source}>
            <Text style={type.body}>{origineCredit(credit, { avecDate: true })}</Text>
            <BigButton
              variant="secondary"
              icon={credit.sourceType === 'vente' ? 'basket-outline' : 'truck-delivery-outline'}
              label={credit.sourceType === 'vente' ? 'Voir la vente' : "Voir l'achat"}
              onPress={onOpenSource}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Line({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <View style={styles.line}>
      <Text style={styles.lineLabel}>{label}</Text>
      <Text style={[styles.lineValue, danger && styles.danger]}>{value}</Text>
    </View>
  );
}

const PaiementRow = memo(function PaiementRow({ item, onPress }: { item: Paiement; onPress: (id: number) => void }) {
  return (
    <Pressable
      onPress={() => onPress(item.id)}
      accessibilityRole="button"
      accessibilityHint="Modifier ou supprimer ce paiement"
      style={({ pressed }) => [surfaces.row, pressed && surfaces.rowPressed]}
    >
      <View style={styles.rowLine}>
        <Text style={styles.rowDate}>{formatDateFr(item.date)}</Text>
        <Text style={styles.rowMontant}>{formatDinars(item.montantMillimes)}</Text>
      </View>
      {item.note ? (
        <Text style={styles.note} numberOfLines={2}>
          {item.note}
        </Text>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
  },
  band: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  side: { ...type.section, color: colors.onPrimary },
  body: { padding: spacing.md, gap: spacing.md },
  resteBlock: { gap: 0 },
  reste: { ...type.display, fontVariant: ['tabular-nums'] },
  danger: { color: colors.danger },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.sunken, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.text },
  lines: { gap: spacing.xs + 2 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.md },
  lineLabel: { ...type.body, color: colors.textMuted },
  lineValue: { ...type.bodyStrong, flexShrink: 1, textAlign: 'right' },
  source: { gap: spacing.sm, paddingTop: spacing.sm + 2, borderTopWidth: 1, borderTopColor: colors.border },
  empty: { ...type.body, paddingHorizontal: spacing.md, color: colors.textMuted },
  rowLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  rowDate: { ...type.bodyStrong, fontVariant: ['tabular-nums'] },
  rowMontant: { ...type.amount, fontSize: 22, lineHeight: 26 },
  note: { ...type.muted, fontStyle: 'italic' },
});
