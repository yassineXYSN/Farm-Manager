import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { field } from '../../components/fieldStyles';
import { FormScroll } from '../../components/FormScroll';
import { Choix, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { EmployeResume } from '../../db/employes';
import { plural } from '../../db/validate';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { emptyEmployeForm, fromEmploye, toEmployeInput, type EmployeFormState } from './employeForm';
import { useDeleteEmploye, useEmploye, useEmployes, useSaveEmploye } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'EmployeForm'>;

const STATUTS: { cle: EmployeFormState['actif']; libelle: string; couleur?: string }[] = [
  { cle: 'oui', libelle: 'Travaille ici', couleur: colors.success },
  { cle: 'non', libelle: 'Est parti' },
];

export function EmployeFormScreen({ navigation, route }: Props) {
  const { employeId } = route.params;
  const employe = useEmploye(employeId);
  // Once loaded, keep the employee even if deleted: the screen is leaving anyway,
  // and must not flash "n'existe plus" on the way out.
  const loaded = useRef<EmployeResume | null>(null);
  if (employe.data) {
    loaded.current = employe.data;
  }

  if (employeId !== undefined && employe.isPending) {
    return <Loading />;
  }
  if (employeId !== undefined && !loaded.current) {
    return (
      <RecordUnavailable
        missingTitle="Cet employé n'existe plus"
        missingMessage="Il a été supprimé."
        error={employe.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  return <EmployeForm employe={loaded.current} navigation={navigation} />;
}

function EmployeForm({ employe, navigation }: { employe: EmployeResume | null; navigation: Props['navigation'] }) {
  const [initial] = useState(() => (employe ? fromEmploye(employe) : emptyEmployeForm()));
  const [form, setForm] = useState(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(initial, form));
  const [error, setError] = useState<string>();
  const [salaireError, setSalaireError] = useState<string>();
  const save = useSaveEmploye();
  const remove = useDeleteEmploye();
  const busy = save.isPending || remove.isPending;
  const employes = useEmployes();
  // The postes he already gave, each once.
  const postes = [...new Set((employes.data ?? []).flatMap((e) => (e.poste ? [e.poste] : [])))];
  const update = (changes: Partial<EmployeFormState>) => setForm((current) => ({ ...current, ...changes }));

  const onSave = async () => {
    setError(undefined);
    setSalaireError(undefined);
    const result = toEmployeInput(form);
    if (!result.ok) {
      setSalaireError(result.error);
      return;
    }
    try {
      const id = await save.mutateAsync({ id: employe?.id, input: result.input });
      allowLeave();
      if (employe) {
        navigation.goBack();
      } else {
        navigation.replace('EmployeDetail', { employeId: id });
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onDelete = async () => {
    if (!employe) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: "Supprimer l'employé",
      message:
        `Supprimer « ${employe.nom} » avec ses jours pointés et ses ${plural(employe.nbVersements, 'paiement')} ? ` +
        "Cette action est définitive. S'il ne travaille plus chez vous, choisissez plutôt « Est parti ».",
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    try {
      await remove.mutateAsync(employe.id);
      allowLeave();
      navigation.navigate('Employes');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <TextField label="Nom" value={form.nom} onChangeText={(nom) => update({ nom })} placeholder="Ex. : Ali Ben Salah" autoCapitalize="words" autoFocus={!employe} />
        <View style={field.row}>
          <View style={styles.moitie}>
            <TextField
              label="Salaire par jour"
              value={form.salaire}
              onChangeText={(salaire) => update({ salaire })}
              keyboardType="decimal-pad"
              suffix="DT"
              amount={false}
              placeholder="Ex. : 35"
              error={salaireError}
            />
          </View>
          <View style={styles.moitie}>
            <TextField label="Téléphone (facultatif)" value={form.telephone} onChangeText={(telephone) => update({ telephone })} keyboardType="phone-pad" />
          </View>
        </View>
        <AutoCompleteField
          label="Poste (facultatif)"
          value={form.poste}
          onChangeText={(poste) => update({ poste })}
          options={postes}
          placeholder="Ex. : Ouvrier, Tractoriste"
        />
        {employe ? <Choix options={STATUTS} valeur={form.actif} onChoix={(actif) => update({ actif })} /> : null}
        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} multiline />
        {employe ? <BigButton compact icon="delete-outline" variant="danger" label="Supprimer l'employé" onPress={onDelete} disabled={busy} /> : null}
      </FormScroll>
      <PiedFormulaire onEnregistrer={onSave} occupe={busy} erreur={error} />
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  moitie: { flex: 1 },
});
