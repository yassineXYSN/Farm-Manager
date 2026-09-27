import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { confirmDestructive } from '../../components/confirm';
import { DateField } from '../../components/DateField';
import { ErrorText } from '../../components/ErrorText';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { OptionalDateField } from '../../components/OptionalDateField';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { TextField } from '../../components/TextField';
import type { Credit, CreditType } from '../../db/credits';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors, fontSize, radius, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { suggestions } from '../../utils/suggestions';
import {
  emptyCreditForm,
  fromCredit,
  nomLabel,
  sideLabel,
  toStandaloneCreditInput,
  type CreditFormErrors,
  type CreditFormState,
} from './creditForm';
import { messageSupprimerCredit } from './messages';
import {
  useClientsEtFournisseurs,
  useCredit,
  useDeleteStandaloneCredit,
  useReadCredit,
  useSaveStandaloneCredit,
} from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'CreditForm'>;

export function CreditFormScreen({ navigation, route }: Props) {
  const { creditId } = route.params;
  const editing = creditId !== undefined;
  const existing = useCredit(creditId);
  // Once loaded, keep the credit even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<Credit | null>(null);
  if (existing.data) {
    loaded.current = existing.data.credit;
  }

  if (editing && existing.isPending) {
    return <Loading />;
  }
  if (editing && !loaded.current) {
    return (
      <RecordUnavailable
        missingTitle="Ce crédit n'existe plus"
        missingMessage="Il a été supprimé."
        error={existing.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const original = loaded.current;
  if (original && original.sourceType !== null) {
    // Only reachable by a stale link: a linked credit is changed from its sale or purchase.
    return (
      <RecordUnavailable
        missingTitle="Ce crédit se modifie ailleurs"
        missingMessage={
          original.sourceType === 'vente' ? "Il vient d'une vente : modifiez la vente." : "Il vient d'un achat : modifiez l'achat."
        }
        onBack={() => navigation.goBack()}
      />
    );
  }
  const initial = original ? fromCredit(original) : emptyCreditForm(todayIso());
  // Mounted once the credit is known, so the fields start from its values.
  return <CreditForm original={original} initial={initial} navigation={navigation} />;
}

interface FormProps {
  original: Credit | null;
  initial: CreditFormState;
  navigation: Props['navigation'];
}

const SIDES: { value: CreditType; label: string; color: string }[] = [
  { value: 'client', label: sideLabel('client'), color: colors.success },
  { value: 'fournisseur', label: sideLabel('fournisseur'), color: colors.danger },
];

function CreditForm({ original, initial, navigation }: FormProps) {
  const [form, setForm] = useState(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(initial, form));
  const [errors, setErrors] = useState<CreditFormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const scroll = useRef<ScrollView>(null);
  // Set synchronously on the first tap: a quick double tap must not save the credit twice.
  const submitting = useRef(false);
  const save = useSaveStandaloneCredit();
  const remove = useDeleteStandaloneCredit();
  const readCredit = useReadCredit();
  const noms = useClientsEtFournisseurs();
  const busy = save.isPending || remove.isPending;
  const bottomInset = useSafeAreaInsets().bottom;

  const update = (changes: Partial<CreditFormState>) => setForm((current) => ({ ...current, ...changes }));
  const dejaSuggeres = form.type === 'client' ? noms.data?.clients : noms.data?.fournisseurs;

  const onSave = async () => {
    if (submitting.current) {
      return;
    }
    const result = toStandaloneCreditInput(form);
    if (!result.ok) {
      setErrors(result.errors);
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    submitting.current = true;
    setErrors({});
    setSaveError(undefined);
    try {
      const id = await save.mutateAsync({ id: original?.id, input: result.input });
      allowLeave();
      if (original) {
        navigation.goBack();
      } else {
        navigation.replace('CreditDetail', { creditId: id });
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
    // Counted now, not when the form opened: payments may have been made since.
    const current = (await readCredit(original.id))?.credit ?? original;
    const confirmed = await confirmDestructive({
      title: 'Supprimer le crédit',
      message: messageSupprimerCredit(current.type, current),
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    submitting.current = true;
    try {
      await remove.mutateAsync(original.id);
      allowLeave();
      navigation.popToTop();
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <KeyboardAwareScreen>
      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]}
        keyboardShouldPersistTaps="handled"
      >
        <SegmentedSwitch options={SIDES} value={form.type} onChange={(type) => update({ type })} />

        <View style={styles.group}>
          <TextField
            label={nomLabel(form.type)}
            value={form.nom}
            onChangeText={(nom) => update({ nom })}
            placeholder={form.type === 'client' ? 'Qui nous doit' : 'À qui nous devons'}
            autoCapitalize="words"
            error={errors.nom}
            autoFocus={!original}
          />
          <View style={styles.chips}>
            {suggestions(dejaSuggeres ?? [], form.nom).map((nom) => (
              <Chip key={nom} label={nom} icon="account-outline" onPress={() => update({ nom })} />
            ))}
          </View>
        </View>

        <TextField
          label="Montant"
          value={form.montant}
          onChangeText={(montant) => update({ montant })}
          keyboardType="decimal-pad"
          suffix="DT"
          placeholder="Ex. : 1700 ou 1700,500"
          error={errors.montant}
        />

        <TextField
          label="Motif"
          value={form.motif}
          onChangeText={(motif) => update({ motif })}
          placeholder="Ex. : avance, raisin, location du tracteur"
          error={errors.motif}
        />

        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />

        <OptionalDateField
          label="À payer avant le (facultatif)"
          value={form.dateEcheance}
          onChange={(dateEcheance) => update({ dateEcheance })}
        />

        {original && original.montantPayeMillimes > 0 ? (
          <View style={styles.paye}>
            <Text style={styles.payeText}>Déjà payé : {formatDinars(original.montantPayeMillimes)}</Text>
          </View>
        ) : null}

        {saveError ? <ErrorText message={saveError} /> : null}

        <BigButton icon="content-save-outline" label="Enregistrer" onPress={onSave} disabled={busy} />
        {original ? (
          <BigButton icon="delete-outline" variant="danger" label="Supprimer le crédit" onPress={onDelete} disabled={busy} />
        ) : null}
      </ScrollView>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  paye: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  payeText: { fontSize: fontSize.body, fontWeight: '600', color: colors.text },
});
