import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';

import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { DateField } from '../../components/DateField';
import { FormScroll } from '../../components/FormScroll';
import { Choix, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { TypeVersement, Versement } from '../../db/employes';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors } from '../../theme';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { CaisseVersementField } from './CaisseVersementField';
import { emptyVersementForm, fromVersement, toVersementInput, type VersementFormState } from './employeForm';
import { useDeleteVersement, useDerniereCaisseVersement, useEmploye, useSaveVersement, useVersement } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'VersementForm'>;

const TYPES: { cle: TypeVersement; libelle: string; couleur: string }[] = [
  { cle: 'salaire', libelle: 'Salaire', couleur: colors.primary },
  { cle: 'avance', libelle: 'Avance', couleur: colors.warning },
];

export function VersementFormScreen({ navigation, route }: Props) {
  const { employeId, versementId, type } = route.params;
  const editing = versementId !== undefined;
  const employe = useEmploye(employeId);
  const existant = useVersement(versementId);
  const derniereCaisse = useDerniereCaisseVersement();
  // Once loaded, keep the payment even if deleted: the screen is leaving anyway.
  const loaded = useRef<Versement | null>(null);
  if (existant.data) {
    loaded.current = existant.data;
  }

  if (employe.isPending || derniereCaisse.isPending || (editing && existant.isPending)) {
    return <Loading />;
  }
  if (!employe.data || (editing && !loaded.current)) {
    return (
      <RecordUnavailable
        missingTitle={employe.data ? "Ce paiement n'existe plus" : "Cet employé n'existe plus"}
        missingMessage="Il a été supprimé."
        error={employe.error ?? existant.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const initial = loaded.current ? fromVersement(loaded.current) : emptyVersementForm(type ?? 'salaire', todayIso(), employe.data.resteMillimes, derniereCaisse.data ?? null);
  return <VersementForm employeId={employeId} original={loaded.current} initial={initial} navigation={navigation} />;
}

interface FormProps {
  employeId: number;
  original: Versement | null;
  initial: VersementFormState;
  navigation: Props['navigation'];
}

function VersementForm({ employeId, original, initial, navigation }: FormProps) {
  const [baseline] = useState(initial);
  const [form, setForm] = useState(baseline);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(baseline, form));
  const [montantError, setMontantError] = useState<string>();
  const [error, setError] = useState<string>();
  // Set synchronously on the first tap: a quick double tap must not pay twice.
  const submitting = useRef(false);
  const save = useSaveVersement();
  const remove = useDeleteVersement();
  const busy = save.isPending || remove.isPending;
  const update = (changes: Partial<VersementFormState>) => setForm((current) => ({ ...current, ...changes }));

  const onSave = async () => {
    if (submitting.current) {
      return;
    }
    const result = toVersementInput(form);
    if (!result.ok) {
      setMontantError(result.error);
      return;
    }
    submitting.current = true;
    setMontantError(undefined);
    setError(undefined);
    try {
      await save.mutateAsync({ employeId, id: original?.id, input: result.input });
      allowLeave();
      navigation.goBack();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  const onDelete = async () => {
    if (!original || submitting.current) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: 'Supprimer le paiement',
      message: "Supprimer ce paiement ? Ce qu'il reste à payer sera recalculé.",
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
      setError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <Choix options={TYPES} valeur={form.type} onChoix={(type) => update({ type })} />
        <TextField
          label="Montant"
          value={form.montant}
          onChangeText={(montant) => update({ montant })}
          keyboardType="decimal-pad"
          suffix="DT"
          placeholder="Ex. : 150 ou 150,500"
          error={montantError}
          autoFocus={!original}
        />
        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />
        <CaisseVersementField caisseId={form.caisseId} onChange={(caisseId) => update({ caisseId })} />
        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} placeholder="Ex. : payé en espèces" multiline />
        {original ? <BigButton compact icon="delete-outline" variant="danger" label="Supprimer le paiement" onPress={onDelete} disabled={busy} /> : null}
      </FormScroll>
      <PiedFormulaire onEnregistrer={onSave} occupe={busy} erreur={error} />
    </KeyboardAwareScreen>
  );
}
