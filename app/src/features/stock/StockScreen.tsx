import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useLayoutEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { HeaderIconButton } from '../../components/HeaderIconButton';
import { Loading } from '../../components/Loading';
import { PressableScale } from '../../components/PressableScale';
import { ScreenFooter } from '../../components/ScreenFooter';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { TextField } from '../../components/TextField';
import { ListSeparator, surfaces } from '../../components/ui';
import { normalizeLabel } from '../../db/seed/rubriques';
import type { StockProduit } from '../../db/stock';
import { plural } from '../../db/validate';
import { colors, fonts, radii, spacing, type } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { formatQuantite } from '../../utils/quantite';
import { useSitesStock, useStock } from './queries';

type Vue = 'produit' | 'site';

const VUES: { value: Vue; label: string }[] = [
  { value: 'produit', label: 'Par produit' },
  { value: 'site', label: 'Par site' },
];

/** One product held at the chosen site. */
interface LigneSite {
  produit: StockProduit;
  milli: number;
}

/** What each site holds: product lines (what is left there, not zero), by site id. */
function contenuDesSites(produits: StockProduit[]): Map<number, LigneSite[]> {
  const sites = new Map<number, LigneSite[]>();
  for (const produit of produits) {
    for (const site of produit.parSite) {
      if (site.milli !== 0) {
        sites.set(site.siteId, [...(sites.get(site.siteId) ?? []), { produit, milli: site.milli }]);
      }
    }
  }
  return sites;
}

/** Stock: every product with what is left of it, or every site with what it holds; searchable. */
export function StockScreen() {
  const navigation = useNavigation();
  const stock = useStock();
  const sitesStock = useSitesStock();
  const [recherche, setRecherche] = useState('');
  const [vue, setVue] = useState<Vue>('produit');
  const [siteChoisi, setSiteChoisi] = useState<number | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Stock',
      headerRight: () => (
        <HeaderIconButton icon="microsoft-excel" label="Importer depuis Excel" onPress={() => navigation.navigate('ImportStock')} />
      ),
    });
  }, [navigation]);

  if (stock.isPending || sitesStock.isPending) {
    return <Loading />;
  }
  const tous = stock.data ?? [];
  const cle = normalizeLabel(recherche);
  const produits = cle ? tous.filter((produit) => normalizeLabel(produit.nom).includes(cle)) : tous;

  const sites = sitesStock.data ?? [];
  const contenu = contenuDesSites(produits);
  // The chosen site, or the first one that holds something, until he picks.
  const actif = sites.find((site) => site.id === siteChoisi) ?? sites.find((site) => contenu.has(site.id)) ?? sites[0];
  const lignes = (actif ? contenu.get(actif.id) : undefined) ?? [];
  const parSite = vue === 'site';

  const entete = (
    <View style={surfaces.listHeader}>
      {stock.isError ? <ErrorText message={errorMessage(stock.error)} /> : null}
      {tous.length > 0 ? (
        <>
          <SegmentedSwitch options={VUES} value={vue} onChange={setVue} />
          <TextField label="Chercher un produit" value={recherche} onChangeText={setRecherche} placeholder="Ex. : soufre" autoCapitalize="none" />
          {parSite ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sites}>
                {sites.map((site) => (
                  <SiteCarte
                    key={site.id}
                    nom={site.nom}
                    nb={contenu.get(site.id)?.length ?? 0}
                    selected={site.id === actif?.id}
                    onPress={() => setSiteChoisi(site.id)}
                  />
                ))}
              </ScrollView>
              <Text style={type.muted}>{actif ? `${actif.nom} : ${plural(lignes.length, 'produit')}` : 'Aucun site'}</Text>
            </>
          ) : (
            <Text style={type.muted}>{plural(produits.length, 'produit')}</Text>
          )}
        </>
      ) : null}
    </View>
  );

  const vide = stock.isError ? null : tous.length === 0 ? (
    <EmptyState
      icon="warehouse"
      title="Aucun produit"
      message="Ajoutez vos produits (engrais, traitements, gasoil…) puis notez chaque entrée et chaque sortie. Ou reprenez votre fichier Excel de mouvements."
      action={{ label: 'Importer depuis Excel', icon: 'microsoft-excel', onPress: () => navigation.navigate('ImportStock') }}
    />
  ) : parSite ? (
    <EmptyState
      icon="warehouse"
      title="Rien sur ce site"
      message="Aucun produit n'est en stock ici. Transférez-en depuis un autre site ou notez une entrée."
    />
  ) : (
    <EmptyState icon="magnify" title="Aucun produit trouvé" message="Aucun produit ne porte ce nom. Effacez la recherche pour tout revoir." />
  );

  const refresh = (
    <RefreshControl
      refreshing={stock.isRefetching}
      onRefresh={() => {
        void stock.refetch();
        void sitesStock.refetch();
      }}
      colors={[colors.text]}
      progressBackgroundColor={colors.accent}
    />
  );

  return (
    <View style={surfaces.screen}>
      {parSite ? (
        <FlatList
          data={lignes}
          keyExtractor={(ligne) => String(ligne.produit.id)}
          renderItem={({ item }) => (
            <SiteLigne
              ligne={item}
              onPress={() => navigation.navigate('ProduitDetail', { produitId: item.produit.id })}
              onTransferer={() => navigation.navigate('TransfertForm', { produitId: item.produit.id, siteId: actif?.id })}
            />
          )}
          ItemSeparatorComponent={ListSeparator}
          contentContainerStyle={surfaces.listContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={refresh}
          ListHeaderComponent={entete}
          ListEmptyComponent={vide}
        />
      ) : (
        <FlatList
          data={produits}
          keyExtractor={(produit) => String(produit.id)}
          renderItem={({ item }) => (
            <ProduitRow produit={item} onPress={() => navigation.navigate('ProduitDetail', { produitId: item.id })} />
          )}
          ItemSeparatorComponent={ListSeparator}
          contentContainerStyle={surfaces.listContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={refresh}
          ListHeaderComponent={entete}
          // An empty state under a loading error would claim there is nothing.
          ListEmptyComponent={vide}
        />
      )}
      <ScreenFooter>
        <View style={styles.boutons}>
          <View style={styles.bouton}>
            {parSite ? (
              <BigButton compact variant="secondary" icon="swap-horizontal" label="Transférer" onPress={() => navigation.navigate('TransfertForm', { siteId: actif?.id })} />
            ) : (
              <BigButton compact variant="secondary" icon="plus" label="Nouveau produit" onPress={() => navigation.navigate('ProduitForm', {})} />
            )}
          </View>
          {tous.length > 0 ? (
            <View style={styles.bouton}>
              {/* He types the product there, like in the widget's "+ Stock". */}
              <BigButton
                compact
                icon="swap-vertical"
                label="Entrée / sortie"
                onPress={() => navigation.navigate('MouvementForm', parSite && actif ? { siteId: actif.id } : {})}
              />
            </View>
          ) : null}
        </View>
      </ScreenFooter>
    </View>
  );
}

/** A site he can pick: its name and how many products it holds; the picked one is printed in ink. */
function SiteCarte({ nom, nb, selected, onPress }: { nom: string; nb: number; selected: boolean; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${nom}, ${plural(nb, 'produit')}`}
      accessibilityState={{ selected }}
      style={[styles.carte, selected && styles.carteActive]}
    >
      <Text style={[styles.carteNom, selected && styles.carteTexteActif]} numberOfLines={1}>
        {nom}
      </Text>
      <Text style={[styles.carteNb, selected && styles.carteTexteActif]}>{plural(nb, 'produit')}</Text>
    </PressableScale>
  );
}

/** One product held at a site: its name, the quantity left there, and a way to move it elsewhere. */
function SiteLigne({ ligne, onPress, onTransferer }: { ligne: LigneSite; onPress: () => void; onTransferer: () => void }) {
  const negatif = ligne.milli < 0;
  return (
    <View style={[surfaces.row, styles.row]}>
      <Pressable onPress={onPress} accessibilityRole="button" style={[styles.row, styles.left]}>
        <Text style={[styles.nom, styles.left]} numberOfLines={2}>
          {ligne.produit.nom}
        </Text>
        <Text style={[styles.total, negatif && styles.negatif]}>{formatQuantite(ligne.milli, ligne.produit.unite)}</Text>
      </Pressable>
      <PressableScale
        onPress={onTransferer}
        accessibilityRole="button"
        accessibilityLabel={`Transférer ${ligne.produit.nom} vers un autre site`}
        hitSlop={4}
        style={styles.transfert}
      >
        <MaterialCommunityIcons name="swap-horizontal" size={22} color={colors.text} />
      </PressableScale>
    </View>
  );
}

/** One product: its name, where it is, and the quantity left. */
function ProduitRow({ produit, onPress }: { produit: StockProduit; onPress: () => void }) {
  const negatif = produit.totalMilli < 0;
  const sites = produit.parSite.filter((site) => site.milli !== 0);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [surfaces.row, styles.row, pressed && surfaces.rowPressed]}>
      <View style={styles.left}>
        <Text style={styles.nom} numberOfLines={2}>
          {produit.nom}
        </Text>
        <Text style={type.muted} numberOfLines={2}>
          {produit.nbMouvements === 0
            ? 'Aucun mouvement'
            : sites.length === 0
              ? 'Épuisé'
              : sites.map((site) => `${site.siteNom} : ${formatQuantite(site.milli, produit.unite)}`).join('  ·  ')}
        </Text>
      </View>
      <View style={styles.right}>
        <Text style={[styles.total, negatif && styles.negatif, produit.totalMilli === 0 && styles.zero]}>
          {formatQuantite(produit.totalMilli, produit.unite)}
        </Text>
        {negatif ? <Text style={styles.alerte}>stock négatif</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boutons: { flexDirection: 'row', gap: spacing.sm },
  bouton: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  left: { flex: 1, gap: 2 },
  nom: { ...type.bodyStrong },
  right: { alignItems: 'flex-end', maxWidth: '45%' },
  total: { fontFamily: fonts.condensedHeavy, fontSize: 24, lineHeight: 28, color: colors.text, fontVariant: ['tabular-nums'] },
  negatif: { color: colors.danger },
  zero: { color: colors.textMuted },
  alerte: { ...type.caption, color: colors.danger },
  sites: { gap: spacing.sm, paddingVertical: 2 },
  carte: {
    minWidth: 120,
    maxWidth: 200,
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  carteActive: { backgroundColor: colors.text, borderColor: colors.text },
  carteNom: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  carteNb: { ...type.caption },
  carteTexteActif: { color: colors.surface },
  transfert: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
