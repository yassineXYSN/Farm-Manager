import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { memo, useCallback, useLayoutEffect } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { ScreenFooter } from '../../components/ScreenFooter';
import type { Credit, Paiement } from '../../db/credits';
import type { RootStackParamList } from '../../navigation/types';
import { colors, fontSize, radius, spacing } from '../../theme';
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
    <View style={styles.screen}>
      <FlatList
        data={[...paiements].reverse()}
        keyExtractor={(paiement) => String(paiement.id)}
        renderItem={({ item }) => <PaiementRow item={item} onPress={openPaiement} />}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View style={styles.header}>
            <CreditCard credit={loaded} onOpenSource={openSource} />
            <Text style={styles.sectionTitle}>{loaded.type === 'client' ? 'Paiements reçus' : 'Paiements faits'}</Text>
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>Aucun paiement pour l'instant.</Text>}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[colors.primary]} />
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
  return (
    <View style={[styles.card, retard && styles.cardRetard]}>
      <Text style={[styles.side, { color: credit.type === 'client' ? colors.success : colors.danger }]}>
        {sideLabel(credit.type)}
      </Text>
      <Text style={styles.label}>Reste à payer</Text>
      <Text style={[styles.reste, retard && styles.danger]}>{formatDinars(credit.resteMillimes)}</Text>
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
      ) : (
        <View style={styles.source}>
          <Text style={styles.sourceText}>{origineCredit(credit, { avecDate: true })}</Text>
          <BigButton
            variant="secondary"
            icon={credit.sourceType === 'vente' ? 'fruit-grapes-outline' : 'truck-delivery-outline'}
            label={credit.sourceType === 'vente' ? 'Voir la vente' : "Voir l'achat"}
            onPress={onOpenSource}
          />
        </View>
      )}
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
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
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
  cardRetard: { borderColor: colors.danger, borderLeftWidth: 6 },
  side: { fontSize: fontSize.label, fontWeight: '700' },
  label: { fontSize: fontSize.label, color: colors.textMuted },
  reste: { fontSize: fontSize.heading, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  danger: { color: colors.danger, fontWeight: '700' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.md },
  lineLabel: { fontSize: fontSize.body, color: colors.textMuted },
  lineValue: { flexShrink: 1, textAlign: 'right', fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  source: { gap: spacing.sm, marginTop: spacing.sm },
  sourceText: { fontSize: fontSize.body, color: colors.text },
  sectionTitle: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  empty: { paddingHorizontal: spacing.md, fontSize: fontSize.body, color: colors.textMuted },
  row: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 4, gap: 2 },
  pressed: { backgroundColor: colors.surfacePressed },
  rowLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  rowDate: { fontSize: fontSize.body, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  rowMontant: { fontSize: fontSize.body, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  note: { fontSize: fontSize.label, color: colors.textMuted, fontStyle: 'italic' },
  separator: { height: 1, backgroundColor: colors.border },
});
