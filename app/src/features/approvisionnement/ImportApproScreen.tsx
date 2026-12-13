import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import type { ResultatImportAppro } from '../../db/importAppro';
import { plural } from '../../db/validate';
import { colors, spacing } from '../../theme';
import { formatDinars, sommeMillimes } from '../../utils/currency';
import { formatDateFr } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { decrireFichier } from '../sauvegarde/fichiers';
import { carte } from '../sauvegarde/styles';
import type { ApproLu } from './lectureAppro';
import { useApercuImportAppro, useChoisirClasseurAppro, useImporterAppro, type ClasseurAppro } from './queries';

type Etape =
  | { type: 'choix' }
  | { type: 'apercu'; nomFichier: string; lu: ApproLu }
  | { type: 'terminee'; resultat: ResultatImportAppro; copie: string };

/**
 * Approvisionnement → Importer depuis Excel: pick the workbook, see what its
 * sheets hold and what they change, then import. Nothing is written before
 * "Importer", and a copy of the phone's data is kept first. Importing an
 * updated workbook again only adds the new purchases.
 */
export function ImportApproScreen() {
  const navigation = useNavigation();
  const [etape, setEtape] = useState<Etape>({ type: 'choix' });
  const choisir = useChoisirClasseurAppro();
  const importer = useImporterAppro();
  const bottomInset = useSafeAreaInsets().bottom;

  const ouvrir = () =>
    choisir.mutate(undefined, {
      onSuccess: (classeur: ClasseurAppro | null) => {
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
            <Text style={carte.title}>Reprendre vos achats Excel</Text>
            <Text style={carte.text}>
              Choisissez votre classeur Excel (.xlsx). Les feuilles avec les colonnes Date, Article, Valeur, Fournisseur et N°
              Bon de Livraison sont lues. Une feuille dont le nom contient « externe » ou « hors » va dans « Hors société »,
              les autres dans « De notre société ».
            </Text>
            <Text style={carte.muted}>
              Ces anciens achats sont importés payés comptant, sans crédit. Rien n'est enregistré avant que vous ayez vu
              l'aperçu et touché « Importer ».
            </Text>
          </View>
          <BigButton icon="microsoft-excel" label={choisir.isPending ? 'Lecture du fichier…' : 'Choisir le fichier Excel'} onPress={ouvrir} disabled={choisir.isPending} />
          {choisir.error ? <ErrorText message={errorMessage(choisir.error)} /> : null}
          {choisir.data && !choisir.data.lu ? (
            <ErrorText message="Aucune feuille de ce fichier n'a les colonnes Date, Article et Valeur. Rien ne peut être importé." />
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
            {plural(etape.resultat.nbImportes, 'achat')} ajouté{etape.resultat.nbImportes > 1 ? 's' : ''}
            {etape.resultat.nbDoublons > 0 ? ` (${etape.resultat.nbDoublons} déjà présent${etape.resultat.nbDoublons > 1 ? 's' : ''})` : ''}.
          </Text>
          <Text style={carte.muted}>
            Une copie de vos données d'avant est gardée sur le téléphone : {decrireFichier(etape.copie)?.libelle ?? etape.copie}.
          </Text>
          <BigButton icon="truck-delivery-outline" label="Voir les approvisionnements" onPress={() => navigation.goBack()} />
        </View>
      ) : null}
    </ScrollView>
  );
}

interface ApercuProps {
  nomFichier: string;
  lu: ApproLu;
  enCours: boolean;
  erreur?: string;
  onAutre: () => void;
  onImporter: () => void;
}

function Apercu({ nomFichier, lu, enCours, erreur, onAutre, onImporter }: ApercuProps) {
  const apercu = useApercuImportAppro(lu.lignes);
  const plan = apercu.isPlaceholderData ? undefined : apercu.data;
  const dates = lu.lignes.map((ligne) => ligne.date).sort();
  const interne = lu.lignes.filter((l) => l.source === 'interne').length;

  return (
    <>
      <View style={carte.card}>
        <Text style={carte.title}>Aperçu</Text>
        <Text style={carte.text}>{nomFichier}</Text>
        <Text style={carte.text}>
          {plural(lu.lignes.length, 'achat')} pour {formatDinars(sommeMillimes(lu.lignes.map((l) => l.valeurMillimes)))}
          {dates.length > 0 ? `, du ${formatDateFr(dates[0])} au ${formatDateFr(dates[dates.length - 1])}` : ''}
        </Text>
        <Text style={carte.muted}>
          {interne} de notre société, {lu.lignes.length - interne} hors société.
        </Text>
        {plan ? (
          <>
            {plan.doublons > 0 ? (
              <Text style={carte.text}>
                {plan.doublons === lu.lignes.length
                  ? 'Tous ces achats sont déjà dans l’application : rien ne sera ajouté.'
                  : `${plural(plan.doublons, 'achat')} déjà dans l’application : pas ajouté${plan.doublons > 1 ? 's' : ''} une deuxième fois.`}
              </Text>
            ) : null}
          </>
        ) : null}
      </View>

      {lu.ignorees.map((ligne) => (
        <Text key={`${ligne.texte}${ligne.ligneExcel}`} style={carte.danger}>
          Ligne {ligne.ligneExcel} non importée ({ligne.raison}) : {ligne.texte}
        </Text>
      ))}

      {apercu.error ? <ErrorText message={errorMessage(apercu.error)} /> : null}
      {erreur ? <ErrorText message={erreur} /> : null}
      <Text style={carte.muted}>Avant d'importer, l'application garde une copie de vos données actuelles sur le téléphone.</Text>
      <BigButton
        icon="database-import-outline"
        label={enCours ? 'Import en cours…' : plan && plan.aEcrire.length > 0 ? `Importer ${plural(plan.aEcrire.length, 'achat')}` : 'Rien à importer'}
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
