import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TextInput } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { FormScroll } from '../../components/FormScroll';
import { Enregistre, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { PhotoField } from '../../components/PhotoField';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { CaisseResume } from '../../db/caisses';
import type { Rubrique } from '../../db/rubriques';
import type { Transaction } from '../../db/transactions';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { ChampsOperation, entreesPermises } from './ChampsOperation';
import {
  useApporteurs,
  useCaisses,
  useDeleteTransaction,
  useLastEntryKind,
  useRubriques,
  useSaveTransaction,
  useTransaction,
} from './queries';
import {
  dropMissingRubrique,
  emptyTransactionForm,
  fromTransaction,
  nextAfterSave,
  toTransactionInput,
  type TransactionFormState,
} from './transactionForm';

type Props = NativeStackScreenProps<RootStackParamList, 'TransactionForm'>;

export function TransactionFormScreen({ navigation, route }: Props) {
  const { caisseId, transactionId } = route.params;
  const editing = transactionId !== undefined;
  const existing = useTransaction(transactionId);
  const lastKind = useLastEntryKind(caisseId);
  const rubriques = useRubriques(caisseId);
  const caisses = useCaisses();
  // Once loaded, keep the entry even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<Transaction | null>(null);
  if (existing.data) {
    loaded.current = existing.data;
  }

  if ((editing ? existing.isPending : lastKind.isPending) || rubriques.isPending || caisses.isPending) {
    return <Loading />;
  }
  if (editing && !loaded.current) {
    return (
      <RecordUnavailable
        missingTitle="Cette opération n'existe plus"
        missingMessage="Elle a été supprimée."
        error={existing.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const original = loaded.current;
  const liste = caisses.data ?? [];
  // Only the global caisse takes entrées (R28): elsewhere a new one is a dépense.
  const type = entreesPermises(caisseId, liste) ? (lastKind.data ?? 'depense') : 'depense';
  const initial = original ? fromTransaction(original) : emptyTransactionForm(type, todayIso());
  // Mounted once everything is known, so the fields start from the right values.
  return (
    <TransactionForm
      caisseId={caisseId}
      caisses={liste}
      original={original}
      initial={initial}
      rubriques={rubriques.data ?? []}
      navigation={navigation}
    />
  );
}

interface FormProps {
  caisseId: number;
  caisses: CaisseResume[];
  original: Transaction | null;
  initial: TransactionFormState;
  rubriques: Rubrique[];
  navigation: Props['navigation'];
}

function TransactionForm({ caisseId, caisses, original, initial, rubriques, navigation }: FormProps) {
  const [form, setForm] = useState(initial);
  // What the form started from, or was reset to by "ajouter une autre".
  const [baseline, setBaseline] = useState(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(baseline, form));
  const [montantError, setMontantError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const montant = useRef<TextInput>(null);
  const apporteur = useRef<TextInput>(null);
  // Set synchronously on the first tap: React Query reports "pending" a tick
  // later, and a quick double tap must not save the entry twice.
  const submitting = useRef(false);
  const save = useSaveTransaction();
  const remove = useDeleteTransaction();
  const apporteurs = useApporteurs();
  const busy = save.isPending || remove.isPending;

  const update = (changes: Partial<TransactionFormState>) => setForm((current) => ({ ...current, ...changes }));

  // In a caisse that only notes dépenses (R28), a new entry says so from its title.
  const depenseSeule = !original && !entreesPermises(caisseId, caisses);
  useLayoutEffect(() => {
    if (depenseSeule) {
      navigation.setOptions({ title: 'Nouvelle dépense' });
    }
  }, [navigation, depenseSeule]);

  // The rubriques list refreshes after any change made from "Gérer les rubriques".
  useEffect(() => {
    setForm((current) => dropMissingRubrique(current, rubriques));
  }, [rubriques]);

  const onSave = async (another: boolean) => {
    if (submitting.current) {
      return;
    }
    const result = toTransactionInput(form);
    if (!result.ok) {
      setMontantError(result.errors.montant);
      montant.current?.focus();
      return;
    }
    submitting.current = true;
    setMontantError(undefined);
    setSaveError(undefined);
    try {
      await save.mutateAsync({
        caisseId,
        id: original?.id,
        input: result.input,
        previousPhotoUri: original?.photoUri ?? null,
      });
      if (another) {
        const somme = formatDinars(result.input.entreeMillimes || result.input.depenseMillimes || 0);
        const next = nextAfterSave(form);
        setForm(next);
        setBaseline(next);
        setMessage(`${form.type === 'entree' ? 'Entrée' : 'Dépense'} de ${somme} enregistrée. Saisissez la suivante.`);
        montant.current?.focus();
      } else {
        allowLeave();
        navigation.goBack();
      }
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  const onDelete = async () => {
    if (!original || submitting.current) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: "Supprimer l'opération",
      message: 'Supprimer cette opération ? Le solde sera recalculé.',
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    submitting.current = true;
    try {
      await remove.mutateAsync(original.id);
      allowLeave();
      navigation.goBack();
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  const entree = form.type === 'entree';
  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <Enregistre message={message} />

        <ChampsOperation
          caisseId={caisseId}
          caisses={caisses}
          valeurs={form}
          onChange={update}
          rubriques={rubriques}
          rubriqueNom={original?.rubriqueNom}
          erreurMontant={montantError}
          montantRef={montant}
          autoFocus={!original}
          entreeExistante={initial.type === 'entree' && original !== null}
          apresDesignation={entree ? () => apporteur.current?.focus() : undefined}
          onGererRubriques={() => navigation.navigate('Rubriques')}
        />

        {entree ? (
          <AutoCompleteField
            ref={apporteur}
            label="Apporteur (qui a mis l'argent)"
            value={form.apporteur}
            onChangeText={(nom) => update({ apporteur: nom })}
            options={apporteurs.data ?? []}
            autoCapitalize="words"
          />
        ) : null}

        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} multiline />

        <PhotoField label="Photo du reçu (facultatif)" value={form.photoUri} onChange={(photoUri) => update({ photoUri })} />

        {original ? (
          <BigButton compact icon="delete-outline" variant="danger" label="Supprimer l'opération" onPress={onDelete} disabled={busy} />
        ) : null}
      </FormScroll>

      <PiedFormulaire
        onEnregistrer={() => onSave(false)}
        onAutre={original ? undefined : () => onSave(true)}
        occupe={busy}
        erreur={saveError}
      />
    </KeyboardAwareScreen>
  );
}
