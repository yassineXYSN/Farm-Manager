import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import type { ResultatImportStock } from '../../db/importStock';
import { plural } from '../../db/validate';
import { colors, spacing } from '../../theme';
import { formatDateFr } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { formatQuantite } from '../../utils/quantite';
import { decrireFichier } from '../sauvegarde/fichiers';
import { carte } from '../sauvegarde/styles';
import type { StockLu } from './lectureStock';
import { useApercuImportStock, useChoisirClasseurStock, useImporterStock, type ClasseurStock } from './queries';

type Etape =
  | { type: 'choix' }
  | { type: 'apercu'; nomFichier: string; lu: StockLu }
  | { type: 'terminee'; resultat: ResultatImportStock; copie: string };

/** The longest list of names the preview spells out. */
const NOMS_MAX = 12;
const liste = (noms: string[]) => (noms.length > NOMS_MAX ? `${noms.slice(0, NOMS_MAX).join(', ')} et ${noms.length - NOMS_MAX} autres` : noms.join(', '));

/**
 * Stock → Importer depuis Excel: pick his workbook, see what its Mouvements
 * sheet holds and what it changes, then import. Nothing is written before
 * "Importer", and a copy of the phone's data is kept first. Importing an
 * updated workbook again only adds the new movements.
 */
export function ImportStockScreen() {
  const navigation = useNavigation();
  const [etape, setEtape] = useState<Etape>({ type: 'choix' });
  const choisir = useChoisirClasseurStock();
  const importer = useImporterStock();
  const bottomInset = useSafeAreaInsets().bottom;

  const ouvrir = () =>
    choisir.mutate(undefined, {
      onSuccess: (classeur: ClasseurStock | null) => {
        if (classeur?.lu) {
          setEtape({ type: 'apercu', nomFichier: classeur.nomFichier, lu: classeur.lu });
        }
      },
    });

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]}>
      {etape.type === 'choix' ? (
        <>
          <View style={carte.card}>
            <Text style={carte.title}>Reprendre votre stock Excel</Text>
            <Text style={carte.text}>
              Choisissez votre classeur Excel (.xlsx). La feuille avec les colonnes Date, Site, Produit, Mouvement (Entree ou
              Sortie) et Quantité est lue : le stock de chaque produit est calculé à partir de ces mouvements.
            </Text>
            <Text style={carte.muted}>
              Le tableau « Stock actuel » du fichier n'est pas lu. Rien n'est enregistré avant que vous ayez vu l'aperçu et
              touché « Importer ». Vous pourrez réimporter le fichier mis à jour : seuls les nouveaux mouvements seront ajoutés.
            </Text>
          </View>
          <BigButton icon="microsoft-excel" label={choisir.isPending ? 'Lecture du fichier…' : 'Choisir le fichier Excel'} onPress={ouvrir} disabled={choisir.isPending} />
          {choisir.error ? <ErrorText message={errorMessage(choisir.error)} /> : null}
          {choisir.data && !choisir.data.lu ? (
            <ErrorText message="Aucune feuille de ce fichier n'a les colonnes Date, Produit, Mouvement et Quantité. Rien ne peut être importé." />
          ) : null}
        </>
      ) : null}

      {etape.type === 'apercu' ? (
        <Apercu
          nomFichier={etape.nomFichier}
          lu={etape.lu}
          enCours={importer.isPending}
          erreur={importer.error ? `L'import a échoué : ${errorMessage(importer.error)} Rien n'a été importé.` : undefined}
          onAutre={() => {
            importer.reset();
            choisir.reset();
            setEtape({ type: 'choix' });
          }}
          onImporter={() =>
            importer.mutate(etape.lu.lignes, { onSuccess: ({ resultat, copie }) => setEtape({ type: 'terminee', resultat, copie }) })
          }
        />
      ) : null}

      {etape.type === 'terminee' ? (
        <View style={carte.card}>
          <Text style={carte.title}>Import terminé</Text>
          <Text style={carte.text}>
            {plural(etape.resultat.nbImportes, 'mouvement')} ajouté{etape.resultat.nbImportes > 1 ? 's' : ''}
            {etape.resultat.nbDoublons > 0 ? ` (${etape.resultat.nbDoublons} déjà présent${etape.resultat.nbDoublons > 1 ? 's' : ''})` : ''}.
          </Text>
          {etape.resultat.nbProduitsCrees > 0 ? <Text style={carte.text}>{plural(etape.resultat.nbProduitsCrees, 'produit')} créé{etape.resultat.nbProduitsCrees > 1 ? 's' : ''}.</Text> : null}
          {etape.resultat.nbSitesCrees > 0 ? <Text style={carte.text}>{plural(etape.resultat.nbSitesCrees, 'site')} créé{etape.resultat.nbSitesCrees > 1 ? 's' : ''}.</Text> : null}
          <Text style={carte.muted}>
            Une copie de vos données d'avant est gardée sur le téléphone : {decrireFichier(etape.copie)?.libelle ?? etape.copie}.
          </Text>
          <BigButton icon="warehouse" label="Voir le stock" onPress={() => navigation.navigate('Stock')} />
        </View>
      ) : null}
    </ScrollView>
  );
}

interface ApercuProps {
  nomFichier: string;
  lu: StockLu;
  enCours: boolean;
  erreur?: string;
  onAutre: () => void;
  onImporter: () => void;
}

function Apercu({ nomFichier, lu, enCours, erreur, onAutre, onImporter }: ApercuProps) {
  const apercu = useApercuImportStock(lu.lignes);
  const plan = apercu.isPlaceholderData ? undefined : apercu.data;
  const dates = lu.lignes.map((ligne) => ligne.date).sort();

  return (
    <>
      <View style={carte.card}>
        <Text style={carte.title}>Aperçu</Text>
        <Text style={carte.text}>{nomFichier}</Text>
        <Text style={carte.text}>
          {plural(lu.lignes.length, 'mouvement')}
          {dates.length > 0 ? ` du ${formatDateFr(dates[0])} au ${formatDateFr(dates[dates.length - 1])}` : ''}
        </Text>
        {plan ? (
          <>
            {plan.doublons > 0 ? (
              <Text style={carte.text}>
                {plan.doublons === lu.lignes.length
                  ? 'Tous ces mouvements sont déjà dans l’application : rien ne sera ajouté.'
                  : `${plural(plan.doublons, 'mouvement')} déjà dans l’application : pas ajouté${plan.doublons > 1 ? 's' : ''} une deuxième fois.`}
              </Text>
            ) : null}
            {plan.produitsNouveaux.length > 0 ? (
              <Text style={carte.muted}>
                {plural(plan.produitsNouveaux.length, 'produit')} à créer : {liste(plan.produitsNouveaux)}.
              </Text>
            ) : null}
            {plan.sitesNouveaux.length > 0 ? <Text style={carte.muted}>Nouveaux sites créés : {plan.sitesNouveaux.join(', ')}.</Text> : null}
          </>
        ) : null}
      </View>

      {plan && plan.negatifs.length > 0 ? (
        <View style={carte.warning}>
          <Text style={carte.strong}>Stock négatif après l'import</Text>
          <Text style={carte.muted}>Ces produits sortent plus qu'ils n'entrent dans votre fichier : il manque probablement une entrée.</Text>
          {plan.negatifs.map((n) => (
            <Text key={`${n.produit}|${n.site}`} style={carte.danger}>
              {n.produit} ({n.site}) : {formatQuantite(n.milli, n.unite)}
            </Text>
          ))}
        </View>
      ) : null}

      {lu.remarques.map((remarque) => (
        <Text key={remarque} style={carte.muted}>
          {remarque}
        </Text>
      ))}
      {lu.ignorees.map((ligne) => (
        <Text key={ligne.ligneExcel} style={carte.danger}>
          Ligne {ligne.ligneExcel} non importée ({ligne.raison}) : {ligne.texte}
        </Text>
      ))}

      {apercu.error ? <ErrorText message={errorMessage(apercu.error)} /> : null}
      {erreur ? <ErrorText message={erreur} /> : null}
      <Text style={carte.muted}>Avant d'importer, l'application garde une copie de vos données actuelles sur le téléphone.</Text>
      <BigButton
        icon="database-import-outline"
        label={enCours ? 'Import en cours…' : plan && plan.aEcrire.length > 0 ? `Importer ${plural(plan.aEcrire.length, 'mouvement')}` : 'Rien à importer'}
        onPress={onImporter}
        disabled={enCours || !plan || plan.aEcrire.length === 0 || apercu.isFetching}
      />
      <BigButton icon="folder-open-outline" variant="secondary" label="Choisir un autre fichier" onPress={onAutre} disabled={enCours} />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md },
});
