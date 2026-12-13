import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import type { TextInput } from 'react-native';

import { EmptyState } from '../../components/EmptyState';
import { FormScroll } from '../../components/FormScroll';
import { Choix, Enregistre, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import type { CaisseResume } from '../../db/caisses';
import type { RootStackParamList } from '../../navigation/types';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { ChampsOperation, entreesPermises } from '../caisses/ChampsOperation';
import { useCaisses, useLastEntryKind, useRubriques, useSaveTransaction } from '../caisses/queries';
import { emptyTransactionForm, toTransactionInput, type TransactionFormState } from '../caisses/transactionForm';
import { useDerniersChoix, useSetDerniersChoix } from './queries';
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
        message="Créez d'abord une caisse, par exemple Céréales ou Élevage."
        action={{ label: 'Créer une caisse', onPress: () => navigation.replace('CaisseForm', {}) }}
      />
    );
  }
  const derniere = liste.find((caisse) => caisse.id === derniers.data?.caisseId);
  return <FormulaireCaisse caisses={liste} caisseInitiale={(derniere ?? liste[0]).id} depuisWidget={depuisWidget} navigation={navigation} />;
}

function FormulaireCaisse({
  caisses,
  caisseInitiale,
  depuisWidget,
  navigation,
}: {
  caisses: CaisseResume[];
  caisseInitiale: number;
  depuisWidget: boolean;
  navigation: Props['navigation'];
}) {
  const [caisseId, setCaisseId] = useState(caisseInitiale);
  const [form, setForm] = useState(emptyTransactionForm('depense', todayIso()));
  const [depart, setDepart] = useState(form);
  const [typeChoisi, setTypeChoisi] = useState(false);
  const [erreurMontant, setErreurMontant] = useState<string>();
  const [erreur, setErreur] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const montant = useRef<TextInput>(null);
  const envoi = useRef(false);

  const derniereSorte = useLastEntryKind(caisseId);
  const rubriques = useRubriques(caisseId);
  const enregistrer = useSaveTransaction();
  const retenir = useSetDerniersChoix();
  const fermer = useFermeture(depuisWidget, hasUnsavedChanges(depart, form));
  const entrees = entreesPermises(caisseId, caisses);

  // Opens on the side he used last in this caisse; only the global caisse takes entrées (R28).
  useEffect(() => {
    if (!typeChoisi && derniereSorte.data) {
      const type = entrees ? derniereSorte.data : 'depense';
      setForm((actuel) => ({ ...actuel, type }));
      setDepart((actuel) => ({ ...actuel, type }));
    }
  }, [derniereSorte.data, typeChoisi, entrees]);

  const changer = (changes: Partial<TransactionFormState>) => {
    if (changes.type) {
      setTypeChoisi(true);
    }
    setForm((actuel) => ({ ...actuel, ...changes }));
  };

  const valider = async (uneAutre: boolean) => {
    if (envoi.current) {
      return;
    }
    const resultat = toTransactionInput(form);
    if (!resultat.ok) {
      setErreurMontant(resultat.errors.montant);
      montant.current?.focus();
      return;
    }
    envoi.current = true;
    setErreurMontant(undefined);
    setErreur(undefined);
    try {
      await enregistrer.mutateAsync({ caisseId, input: resultat.input, previousPhotoUri: null });
      await retenir.mutateAsync({ caisseId }).catch(() => undefined);
      const caisse = caisses.find((c) => c.id === caisseId)?.nom ?? '';
      const somme = formatDinars(resultat.input.entreeMillimes || resultat.input.depenseMillimes || 0);
      const texte = `${form.type === 'entree' ? 'Entrée' : 'Dépense'} de ${somme} enregistrée dans « ${caisse} ».`;
      if (uneAutre) {
        const suivant = emptyTransactionForm(form.type, form.date);
        setForm(suivant);
        setDepart(suivant);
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
      <FormScroll>
        <Enregistre message={message} />
        <Choix
          label="Caisse"
          options={caisses.map((caisse) => ({ cle: caisse.id, libelle: caisse.nom, icone: 'cash-register' as const }))}
          valeur={caisseId}
          onChoix={(id) => {
            setCaisseId(id);
            setTypeChoisi(false);
            setForm((actuel) => ({ ...actuel, rubriqueId: null, type: entreesPermises(id, caisses) ? actuel.type : 'depense' }));
          }}
        />
        <ChampsOperation
          caisseId={caisseId}
          caisses={caisses}
          valeurs={form}
          onChange={changer}
          rubriques={rubriques.data ?? []}
          erreurMontant={erreurMontant}
          montantRef={montant}
          autoFocus
          onGererRubriques={() => navigation.navigate('Rubriques')}
        />
      </FormScroll>
      <PiedFormulaire onEnregistrer={() => valider(false)} onAutre={() => valider(true)} occupe={enregistrer.isPending} erreur={erreur} />
    </KeyboardAwareScreen>
  );
}
