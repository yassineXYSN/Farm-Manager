import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { PickerField } from '../../components/PickerField';
import { SelectModal } from '../../components/SelectModal';
import type { CaisseResume } from '../../db/caisses';
import type { CibleImport, FeuilleAImporter, PlanFeuille, ResultatImport } from '../../db/importCaisses';
import { plural } from '../../db/validate';
import { colors, fontSize, minTouchSize, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { formatDateFr } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { useCaisses } from '../caisses/queries';
import { decrireFichier } from '../sauvegarde/fichiers';
import { carte } from '../sauvegarde/styles';
import { cibleParDefaut, nomLibre } from './cibles';
import type { FeuilleCaisse } from './lectureCaisses';
import { useApercuImport, useChoisirClasseur, useImporter, type ClasseurChoisi } from './queries';

interface Choix {
  importer: boolean;
  cible: CibleImport;
}

type Etape =
  | { type: 'choix' }
  | { type: 'apercu'; classeur: ClasseurChoisi; choix: Choix[] }
  | { type: 'terminee'; resultat: ResultatImport; copie: string };

/**
 * Paramètres → Importer depuis Excel: pick his workbook, see what each sheet
 * holds (checked against the solde Excel shows) and where it goes, then
 * import. Nothing is written before "Importer", and a copy of the phone's
 * data is kept first.
 */
export function ImportExcelScreen() {
  const navigation = useNavigation();
  const caisses = useCaisses();
  const [etape, setEtape] = useState<Etape>({ type: 'choix' });
  const choisir = useChoisirClasseur();
  const importer = useImporter();
  const bottomInset = useSafeAreaInsets().bottom;

  // Where each sheet goes by default depends on the caisses: they must be known first.
  if (caisses.isPending) {
    return <Loading />;
  }
  if (caisses.error) {
    return (
      <View style={styles.content}>
        <ErrorText message={errorMessage(caisses.error)} />
      </View>
    );
  }

  const ouvrir = () =>
    choisir.mutate(undefined, {
      onSuccess: (classeur) => {
        if (classeur) {
          const liste = caisses.data ?? [];
          setEtape({
            type: 'apercu',
            classeur,
            choix: classeur.lues.feuilles.map((feuille) => ({ importer: true, cible: cibleParDefaut(liste, feuille.nom) })),
          });
        }
      },
    });

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]}>
      {etape.type === 'choix' ? (
        <>
          <View style={carte.card}>
            <Text style={carte.title}>Reprendre vos caisses Excel</Text>
            <Text style={carte.text}>
              Choisissez votre classeur Excel (.xlsx). Chaque feuille avec les colonnes Date, Désignation, Rubrique,
              Entrée et Dépenses devient une caisse.
            </Text>
            <Text style={carte.muted}>
              Rien n'est enregistré avant que vous ayez vu l'aperçu et touché « Importer ». Envoyez-vous le fichier par
              WhatsApp ou mettez-le dans Drive, puis choisissez-le ici.
            </Text>
          </View>
          <BigButton
            icon="microsoft-excel"
            label={choisir.isPending ? 'Lecture du fichier…' : 'Choisir le fichier Excel'}
            onPress={ouvrir}
            disabled={choisir.isPending}
          />
          {choisir.error ? <ErrorText message={errorMessage(choisir.error)} /> : null}
        </>
      ) : null}

      {etape.type === 'apercu' ? (
        <Apercu
          classeur={etape.classeur}
          choix={etape.choix}
          caisses={caisses.data ?? []}
          onChoix={(choix) => setEtape({ ...etape, choix })}
          enCours={importer.isPending}
          erreur={importer.error ? `L'import a échoué : ${errorMessage(importer.error)} Rien n'a été importé.` : undefined}
          onAutre={() => {
            importer.reset();
            choisir.reset();
            setEtape({ type: 'choix' });
          }}
          onImporter={(feuilles) =>
            importer.mutate(feuilles, { onSuccess: ({ resultat, copie }) => setEtape({ type: 'terminee', resultat, copie }) })
          }
        />
      ) : null}

      {etape.type === 'terminee' ? (
        <View style={carte.card}>
          <Text style={carte.title}>Import terminé</Text>
          {etape.resultat.caisses.map((caisse) => (
            <Text key={`${caisse.caisseId}-${caisse.nom}`} style={carte.text}>
              {caisse.nom} : {plural(caisse.nbImportees, 'opération')} ajoutée{caisse.nbImportees > 1 ? 's' : ''}
              {caisse.nbDoublons > 0 ? ` (${caisse.nbDoublons} déjà présente${caisse.nbDoublons > 1 ? 's' : ''})` : ''}
            </Text>
          ))}
          <Text style={carte.muted}>
            Une copie de vos données d'avant est gardée sur le téléphone : {decrireFichier(etape.copie)?.libelle ?? etape.copie}.
          </Text>
          <BigButton
            icon="cash-register"
            label="Voir les caisses"
            onPress={() => navigation.reset({ index: 0, routes: [{ name: 'Onglets', params: { screen: 'Caisses' } }] })}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

interface ApercuProps {
  classeur: ClasseurChoisi;
  choix: Choix[];
  caisses: CaisseResume[];
  onChoix: (choix: Choix[]) => void;
  enCours: boolean;
  erreur?: string;
  onAutre: () => void;
  onImporter: (feuilles: FeuilleAImporter[]) => void;
}

function Apercu({ classeur, choix, caisses, onChoix, enCours, erreur, onAutre, onImporter }: ApercuProps) {
  const { feuilles, autres } = classeur.lues;
  // Every sheet is previewed, ticked or not, so ticking one never reloads
  // the preview; only a change of caisse does.
  const cibles = useMemo(() => choix.map((c) => c.cible), [choix]);
  const toutes = useMemo(() => feuilles.map((feuille, index) => ({ cible: cibles[index], lignes: feuille.lignes })), [feuilles, cibles]);
  const apercu = useApercuImport(toutes);
  const plans: (PlanFeuille | undefined)[] = apercu.isPlaceholderData ? [] : (apercu.data ?? []);
  const aImporter = toutes.filter((_, index) => choix[index].importer);
  const total = feuilles.reduce((somme, _, index) => somme + (choix[index].importer ? (plans[index]?.aEcrire.length ?? 0) : 0), 0);
  const changer = (index: number, changes: Partial<Choix>) => onChoix(choix.map((c, i) => (i === index ? { ...c, ...changes } : c)));

  return (
    <>
      <View style={carte.card}>
        <Text style={carte.title}>Aperçu</Text>
        <Text style={carte.text}>{classeur.nomFichier}</Text>
        {feuilles.length === 0 ? (
          <Text style={carte.danger}>
            Aucune feuille de ce fichier n'a les colonnes Date, Désignation et Entrée ou Dépenses. Rien ne peut être importé.
          </Text>
        ) : (
          <Text style={carte.muted}>Touchez une feuille pour l'importer ou non, et choisissez sa caisse.</Text>
        )}
        {autres.length > 0 ? <Text style={carte.muted}>Sans tableau de caisse, ignorée(s) : {autres.join(', ')}.</Text> : null}
      </View>

      {feuilles.map((feuille, index) => (
        <CarteFeuille
          key={`${index}-${feuille.nom}`}
          feuille={feuille}
          choix={choix[index]}
          plan={plans[index]}
          caisses={caisses}
          onChange={(changes) => changer(index, changes)}
        />
      ))}

      {apercu.error ? <ErrorText message={errorMessage(apercu.error)} /> : null}
      {erreur ? <ErrorText message={erreur} /> : null}
      <Text style={carte.muted}>Avant d'importer, l'application garde une copie de vos données actuelles sur le téléphone.</Text>
      <BigButton
        icon="database-import-outline"
        label={enCours ? 'Import en cours…' : total > 0 ? `Importer ${plural(total, 'opération')}` : 'Rien à importer'}
        onPress={() => onImporter(aImporter)}
        disabled={enCours || total === 0 || apercu.isFetching}
      />
      <BigButton icon="folder-open-outline" variant="secondary" label="Choisir un autre fichier" onPress={onAutre} disabled={enCours} />
    </>
  );
}

interface CarteFeuilleProps {
  feuille: FeuilleCaisse;
  choix: Choix;
  plan: PlanFeuille | undefined;
  caisses: CaisseResume[];
  onChange: (changes: Partial<Choix>) => void;
}

const NOUVELLE = 'nouvelle';

function CarteFeuille({ feuille, choix, plan, caisses, onChange }: CarteFeuilleProps) {
  const [choixCaisse, setChoixCaisse] = useState(false);
  const solde = feuille.totalEntreesMillimes - feuille.totalDepensesMillimes;
  const dates = feuille.lignes.map((ligne) => ligne.date).sort();
  const libre = nomLibre(caisses, feuille.nom);
  const cible = choix.cible;
  const nomCible =
    cible.type === 'nouvelle'
      ? `Nouvelle caisse « ${cible.nom} »`
      : `Caisse « ${caisses.find((caisse) => caisse.id === cible.caisseId)?.nom ?? '?'} » (déjà dans l'application)`;

  return (
    <View style={[carte.card, !choix.importer && styles.ignoree]}>
      <Pressable
        onPress={() => onChange({ importer: !choix.importer })}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: choix.importer }}
        style={styles.entete}
      >
        <MaterialCommunityIcons
          name={choix.importer ? 'checkbox-marked' : 'checkbox-blank-outline'}
          size={32}
          color={choix.importer ? colors.primary : colors.textMuted}
        />
        <View style={styles.enteteTexte}>
          <Text style={carte.strong}>Feuille « {feuille.nom} »</Text>
          <Text style={carte.muted}>
            {plural(feuille.lignes.length, 'opération')} · du {formatDateFr(dates[0])} au {formatDateFr(dates[dates.length - 1])}
          </Text>
        </View>
      </Pressable>

      {choix.importer ? (
        <>
          <View style={styles.chiffres}>
            <Ligne libelle="Entrées" valeur={formatDinars(feuille.totalEntreesMillimes)} />
            <Ligne libelle="Dépenses" valeur={formatDinars(feuille.totalDepensesMillimes)} />
            <Ligne libelle="Solde" valeur={formatDinars(solde)} fort />
          </View>
          {feuille.soldeExcelMillimes === null ? null : feuille.soldeExcelMillimes === solde ? (
            <Text style={carte.ok}>✓ Identique au solde de la feuille Excel</Text>
          ) : (
            <Text style={carte.danger}>
              Attention : la feuille Excel affiche un solde de {formatDinars(feuille.soldeExcelMillimes)}. Vérifiez-la avant
              d'importer.
            </Text>
          )}

          <PickerField label="Mettre dans" value={nomCible} onPress={() => setChoixCaisse(true)} />
          <SelectModal
            visible={choixCaisse}
            title={`Feuille « ${feuille.nom} »`}
            options={[
              ...(libre ? [{ key: NOUVELLE, label: `Nouvelle caisse « ${feuille.nom} »` }] : []),
              ...caisses.map((caisse) => ({ key: String(caisse.id), label: caisse.nom, sublabel: 'Ajouter à cette caisse' })),
            ]}
            selectedKey={cible.type === 'nouvelle' ? NOUVELLE : String(cible.caisseId)}
            onSelect={(key) => {
              onChange({ cible: key === NOUVELLE ? { type: 'nouvelle', nom: feuille.nom } : { type: 'existante', caisseId: Number(key) } });
              setChoixCaisse(false);
            }}
            onClose={() => setChoixCaisse(false)}
          />

          {plan ? (
            <View style={styles.details}>
              {plan.doublons > 0 ? (
                <Text style={carte.text}>
                  {plan.doublons === feuille.lignes.length
                    ? 'Toutes ces opérations sont déjà dans cette caisse : rien ne sera ajouté.'
                    : `${plural(plan.doublons, 'opération')} déjà dans cette caisse : pas ajoutée${plan.doublons > 1 ? 's' : ''} une deuxième fois.`}
                </Text>
              ) : null}
              {plan.rubriquesTrouvees.length > 0 ? (
                <Text style={carte.muted}>Rubriques : {plan.rubriquesTrouvees.join(', ')}.</Text>
              ) : null}
              {plan.rubriquesNouvelles.length > 0 ? (
                <Text style={carte.muted}>Nouvelles rubriques créées : {plan.rubriquesNouvelles.join(', ')}.</Text>
              ) : null}
            </View>
          ) : null}
          {feuille.remarques.map((remarque) => (
            <Text key={remarque} style={carte.muted}>
              {remarque}
            </Text>
          ))}
          {feuille.ignorees.map((ligne) => (
            <Text key={ligne.ligneExcel} style={carte.danger}>
              Ligne {ligne.ligneExcel} non importée ({ligne.raison}) : {ligne.texte}
            </Text>
          ))}
        </>
      ) : (
        <Text style={carte.muted}>Cette feuille ne sera pas importée.</Text>
      )}
    </View>
  );
}

function Ligne({ libelle, valeur, fort }: { libelle: string; valeur: string; fort?: boolean }) {
  return (
    <View style={styles.ligne}>
      <Text style={[carte.text, fort && carte.strong]}>{libelle}</Text>
      <Text style={[carte.text, styles.montant, fort && carte.strong]}>{valeur}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md },
  ignoree: { opacity: 0.7 },
  entete: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: minTouchSize },
  enteteTexte: { flex: 1, gap: 2 },
  chiffres: { gap: 2 },
  ligne: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  montant: { fontVariant: ['tabular-nums'], fontSize: fontSize.body },
  details: { gap: spacing.xs },
});
