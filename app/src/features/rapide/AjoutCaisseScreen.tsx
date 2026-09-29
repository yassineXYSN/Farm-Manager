import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, type TextInput } from 'react-native';

import { EmptyState } from '../../components/EmptyState';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { SelectModal } from '../../components/SelectModal';
import type { CaisseResume } from '../../db/caisses';
import { trouverRubrique } from '../../db/rubriques';
import type { RootStackParamList } from '../../navigation/types';
import { colors, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { useCaisses, useLastEntryKind, useRubriques, useSaveTransaction } from '../caisses/queries';
import { rubriquesPour } from '../caisses/transactionForm';
import { ChampRapide, DateRapide, Enregistre, GrosChoix, MontantGeant, PiedRapide, Section, Suggestions } from './composants';
import { useDerniersChoix, useSetDerniersChoix, useSuggestionsCaisse } from './queries';
import { toOperationRapide, type OperationRapide } from './rapideForm';
import { useFermeture } from './useFermeture';

type Props = NativeStackScreenProps<RootStackParamList, 'AjoutCaisse'>;

/** Widget "+ Caisse": an entrée or a dépense in a caisse, in a few taps. */
export function AjoutCaisseScreen({ navigation, route }: Props) {
  const caisses = useCaisses();
  const derniers = useDerniersChoix();
  const depuisWidget = route.params?.depuis === 'widget';

  if (caisses.isPending || derniers.isPending) {
    return <Loading />;
  }
  const liste = caisses.data ?? [];
  if (liste.length === 0) {
    return (
      <EmptyState
        icon="cash-register"
        title="Aucune caisse"
        message="Créez d'abord une caisse, par exemple Céréales ou Vignes."
        action={{ label: 'Créer une caisse', onPress: () => navigation.replace('CaisseForm', {}) }}
      />
    );
  }
  const derniere = liste.find((caisse) => caisse.id === derniers.data?.caisseId);
  return <FormulaireCaisse caisses={liste} caisseInitiale={(derniere ?? liste[0]).id} depuisWidget={depuisWidget} />;
}

const TYPES = [
  { cle: 'depense' as const, libelle: 'Dépense', couleur: colors.danger, icone: 'arrow-up-bold' as const },
  { cle: 'entree' as const, libelle: 'Entrée', couleur: colors.success, icone: 'arrow-down-bold' as const },
];

const AUTRE = -1;

function FormulaireCaisse({
  caisses,
  caisseInitiale,
  depuisWidget,
}: {
  caisses: CaisseResume[];
  caisseInitiale: number;
  depuisWidget: boolean;
}) {
  const vide = (type: OperationRapide['type'], date = todayIso()): OperationRapide => ({
    type,
    montant: '',
    designation: '',
    rubriqueId: null,
    date,
  });
  const [caisseId, setCaisseId] = useState(caisseInitiale);
  const [form, setForm] = useState(vide('depense'));
  const [depart, setDepart] = useState(form);
  // The rubrique follows the désignation until he picks one himself.
  const [rubriqueChoisie, setRubriqueChoisie] = useState(false);
  const [typeChoisi, setTypeChoisi] = useState(false);
  const [erreurs, setErreurs] = useState<{ montant?: string }>({});
  const [erreur, setErreur] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const [autreRubrique, setAutreRubrique] = useState(false);
  const montant = useRef<TextInput>(null);
  const envoi = useRef(false);

  const derniereSorte = useLastEntryKind(caisseId);
  const rubriques = useRubriques(caisseId);
  const suggestions = useSuggestionsCaisse(caisseId, form.type);
  const enregistrer = useSaveTransaction();
  const retenir = useSetDerniersChoix();
  const fermer = useFermeture(depuisWidget, hasUnsavedChanges(depart, form));

  // A caisse that only records dépenses (his project caisses) opens on Dépense, one of entrées on Entrée.
  useEffect(() => {
    if (!typeChoisi && derniereSorte.data) {
      setForm((actuel) => ({ ...actuel, type: derniereSorte.data ?? 'depense' }));
      setDepart((actuel) => ({ ...actuel, type: derniereSorte.data ?? 'depense' }));
    }
  }, [derniereSorte.data, typeChoisi]);

  const duCote = rubriquesPour(rubriques.data ?? [], form.type);
  const changer = (changes: Partial<OperationRapide>) => setForm((actuel) => ({ ...actuel, ...changes }));

  const changerDesignation = (designation: string) => {
    const devinee = rubriqueChoisie ? undefined : trouverRubrique(duCote, designation, { motEntier: true });
    changer(rubriqueChoisie ? { designation } : { designation, rubriqueId: devinee?.id ?? null });
  };

  const optionsRubriques = [
    ...(suggestions.data?.rubriques ?? []).slice(0, 6),
    ...duCote.filter((r) => r.id === form.rubriqueId && !(suggestions.data?.rubriques ?? []).slice(0, 6).some((s) => s.id === r.id)),
  ].map((r) => ({ cle: r.id, libelle: r.nom }));

  const valider = async (uneAutre: boolean) => {
    if (envoi.current) {
      return;
    }
    const resultat = toOperationRapide(caisseId, form);
    if (!resultat.ok) {
      setErreurs(resultat.errors);
      montant.current?.focus();
      return;
    }
    envoi.current = true;
    setErreurs({});
    setErreur(undefined);
    try {
      await enregistrer.mutateAsync({ caisseId, input: resultat.input, previousPhotoUri: null });
      await retenir.mutateAsync({ caisseId }).catch(() => undefined);
      const caisse = caisses.find((c) => c.id === caisseId)?.nom ?? '';
      const somme = formatDinars(resultat.input.entreeMillimes || resultat.input.depenseMillimes || 0);
      const texte = `${form.type === 'entree' ? 'Entrée' : 'Dépense'} de ${somme} enregistrée dans « ${caisse} ».`;
      if (uneAutre) {
        const suivant = vide(form.type, form.date);
        setForm(suivant);
        setDepart(suivant);
        setRubriqueChoisie(false);
        setMessage(texte);
        montant.current?.focus();
      } else {
        fermer(texte);
      }
    } catch (e) {
      setErreur(errorMessage(e));
    } finally {
      envoi.current = false;
    }
  };

  return (
    <KeyboardAwareScreen>
      <ScrollView contentContainerStyle={styles.contenu} keyboardShouldPersistTaps="handled">
        <Enregistre message={message} />
        <Section titre="Caisse">
          <GrosChoix
            options={caisses.map((caisse) => ({ cle: caisse.id, libelle: caisse.nom, icone: 'cash-register' as const }))}
            valeur={caisseId}
            onChoix={(id) => {
              setCaisseId(id);
              setTypeChoisi(false);
              changer({ rubriqueId: null });
              setRubriqueChoisie(false);
            }}
          />
        </Section>
        <GrosChoix
          options={TYPES}
          valeur={form.type}
          onChoix={(type) => {
            setTypeChoisi(true);
            const garde = form.rubriqueId === null || rubriquesPour(rubriques.data ?? [], type).some((r) => r.id === form.rubriqueId);
            changer({ type, rubriqueId: garde ? form.rubriqueId : null });
          }}
        />
        <MontantGeant ref={montant} libelle="Montant" valeur={form.montant} onChange={(m) => changer({ montant: m })} erreur={erreurs.montant} autoFocus />
        <Section titre="Désignation">
          <ChampRapide libelle="Désignation" valeur={form.designation} onChange={changerDesignation} placeholder="Ex. : mazout, ouvriers…" />
          <Suggestions
            items={(suggestions.data?.designations ?? []).map((d) => d.designation).filter((d) => d !== form.designation)}
            onChoix={(designation) => {
              const trouvee = suggestions.data?.designations.find((d) => d.designation === designation);
              changer({ designation, rubriqueId: trouvee?.rubriqueId ?? form.rubriqueId });
              setRubriqueChoisie(false);
            }}
          />
        </Section>
        <Section titre="Rubrique">
          <GrosChoix
            options={[...optionsRubriques, { cle: AUTRE, libelle: optionsRubriques.length > 0 ? 'Autre…' : 'Choisir…', icone: 'dots-horizontal' as const }]}
            valeur={form.rubriqueId}
            onChoix={(id) => {
              if (id === AUTRE) {
                setAutreRubrique(true);
                return;
              }
              setRubriqueChoisie(true);
              changer({ rubriqueId: form.rubriqueId === id ? null : id });
            }}
          />
          <SelectModal
            visible={autreRubrique}
            title="Rubrique"
            options={[{ key: 'aucune', label: 'Aucune rubrique' }, ...duCote.map((r) => ({ key: String(r.id), label: r.nom }))]}
            selectedKey={form.rubriqueId === null ? 'aucune' : String(form.rubriqueId)}
            onSelect={(cle) => {
              setRubriqueChoisie(true);
              changer({ rubriqueId: cle === 'aucune' ? null : Number(cle) });
              setAutreRubrique(false);
            }}
            onClose={() => setAutreRubrique(false)}
          />
        </Section>
        <DateRapide valeur={form.date} onChange={(date) => changer({ date })} />
      </ScrollView>
      <PiedRapide onEnregistrer={() => valider(false)} onAutre={() => valider(true)} occupe={enregistrer.isPending} erreur={erreur} />
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  contenu: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl },
});
