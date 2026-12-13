import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { useEffect, useLayoutEffect } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { ScreenFooter } from '../../components/ScreenFooter';
import { ListSeparator, Panel, StatLine, SectionTitle, surfaces } from '../../components/ui';
import type { Mouvement, StockProduit } from '../../db/stock';
import type { RootStackParamList } from '../../navigation/types';
import { colors, fonts, spacing, type } from '../../theme';
import { formatDateFr } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { formatQuantite } from '../../utils/quantite';
import { useMouvements, useStockProduit } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'ProduitDetail'>;

/** One product: what is left (in total and per site), its movements, and the two buttons that record a new one. */
export function ProduitDetailScreen({ navigation, route }: Props) {
  const { produitId } = route.params;
  const produit = useStockProduit(produitId);
  const mouvements = useMouvements(produitId);
  const isFocused = useIsFocused();

  useLayoutEffect(() => {
    navigation.setOptions({
      title: produit.data?.nom ?? 'Produit',
      headerRight: () => (
        <HeaderIconButton icon="pencil-outline" label="Modifier ou supprimer le produit" onPress={() => navigation.navigate('ProduitForm', { produitId })} />
      ),
    });
  }, [navigation, produit.data?.nom, produitId]);

  // Deleted from its form while this screen was open underneath.
  useEffect(() => {
    if (isFocused && produit.data === null) {
      navigation.navigate('Stock');
    }
  }, [isFocused, produit.data, navigation]);

  if (produit.isPending || mouvements.isPending) {
    return <Loading />;
  }
  const data = mouvements.data ?? [];

  return (
    <View style={surfaces.screen}>
      <FlatList
        data={data}
        keyExtractor={(m) => String(m.id)}
        renderItem={({ item }) => (
          <MouvementRow
            mouvement={item}
            unite={produit.data?.unite ?? ''}
            onPress={() => navigation.navigate('MouvementForm', { produitId, mouvementId: item.id })}
          />
        )}
        ItemSeparatorComponent={ListSeparator}
        contentContainerStyle={surfaces.listContent}
        ListHeaderComponent={
          <View style={surfaces.listHeader}>
            {produit.isError || mouvements.isError ? <ErrorText message={errorMessage(produit.error ?? mouvements.error)} /> : null}
            {produit.data ? <Resume produit={produit.data} /> : null}
            {data.length > 0 ? <SectionTitle title="Mouvements" /> : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState icon="swap-vertical" title="Aucun mouvement" message="Notez ici chaque entrée (achat, livraison) et chaque sortie (traitement, vente) de ce produit." />
        }
      />
      <ScreenFooter>
        <View style={styles.boutons}>
          <View style={styles.bouton}>
            <BigButton icon="arrow-down-bold-box-outline" label="Entrée" onPress={() => navigation.navigate('MouvementForm', { produitId, sens: 'entree' })} />
          </View>
          <View style={styles.bouton}>
            <BigButton icon="arrow-up-bold-box-outline" variant="secondary" label="Sortie" onPress={() => navigation.navigate('MouvementForm', { produitId, sens: 'sortie' })} />
          </View>
        </View>
      </ScreenFooter>
    </View>
  );
}

function Resume({ produit }: { produit: StockProduit }) {
  const negatif = produit.totalMilli < 0;
  return (
    <Panel style={styles.resume}>
      <Text style={type.caption}>Stock total</Text>
      <Text style={[styles.total, negatif && styles.negatif]}>{formatQuantite(produit.totalMilli, produit.unite)}</Text>
      {negatif ? (
        <Text style={styles.alerte}>Stock négatif : il manque une entrée, ou une sortie est en trop.</Text>
      ) : null}
      {produit.parSite.map((site) => (
        <StatLine key={site.siteId} label={site.siteNom} value={formatQuantite(site.milli, produit.unite)} valueStyle={site.milli < 0 ? styles.negatif : undefined} />
      ))}
    </Panel>
  );
}

function MouvementRow({ mouvement, unite, onPress }: { mouvement: Mouvement; unite: string; onPress: () => void }) {
  const entree = mouvement.sens === 'entree';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [surfaces.row, styles.row, pressed && surfaces.rowPressed]}>
      <View style={styles.left}>
        <Text style={type.bodyStrong}>{formatDateFr(mouvement.date)}</Text>
        <Text style={type.muted} numberOfLines={1}>
          {mouvement.siteNom}
          {mouvement.note ? ` · ${mouvement.note}` : ''}
        </Text>
      </View>
      <Text style={[styles.quantite, { color: entree ? colors.success : colors.danger }]}>
        {entree ? '+' : '−'}
        {formatQuantite(mouvement.quantiteMilli, unite)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boutons: { flexDirection: 'row', gap: spacing.sm },
  bouton: { flex: 1 },
  resume: { gap: spacing.xs },
  total: { fontFamily: fonts.condensedHeavy, fontSize: 40, lineHeight: 44, color: colors.text, fontVariant: ['tabular-nums'] },
  negatif: { color: colors.danger },
  alerte: { ...type.label, color: colors.danger },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  left: { flex: 1, gap: 2 },
  quantite: { ...type.amount, fontSize: 22 },
});
