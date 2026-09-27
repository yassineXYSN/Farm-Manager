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
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { Credit, Paiement } from '../../db/credits';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors, fontSize, radius, spacing } from '../../theme';
import { formatDinars, millimesToInput } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { sideLabel } from './creditForm';
import { MESSAGE_SUPPRIMER_PAIEMENT } from './messages';
import { emptyPaiementForm, fromPaiement, toPaiementInput, type PaiementFormState } from './paiementForm';
import { useCredit, useDeletePaiement, useSavePaiement } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'PaiementForm'>;

export function PaiementFormScreen({ navigation, route }: Props) {
  const { creditId, paiementId } = route.params;
  const query = useCredit(creditId);
  // Once loaded, keep the credit and the payment even if they are deleted: the
  // screen is leaving anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<{ credit: Credit; paiement: Paiement | null } | null>(null);
  if (query.data && !loaded.current) {
    const paiement = paiementId === undefined ? null : (query.data.paiements.find((p) => p.id === paiementId) ?? null);
    if (paiementId === undefined || paiement) {
      loaded.current = { credit: query.data.credit, paiement };
    }
  }

  if (query.isPending) {
    return <Loading />;
  }
  if (!loaded.current) {
    const creditGone = !query.data;
    return (
      <RecordUnavailable
        missingTitle={creditGone ? "Ce crédit n'existe plus" : "Ce paiement n'existe plus"}
        missingMessage="Il a été supprimé."
        error={query.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const { credit, paiement } = loaded.current;
  // Mounted once the credit is known, so the fields start from its values.
  return <PaiementForm credit={credit} paiement={paiement} navigation={navigation} />;
}

interface FormProps {
  credit: Credit;
  paiement: Paiement | null;
  navigation: Props['navigation'];
}

function PaiementForm({ credit, paiement, navigation }: FormProps) {
  const initial = paiement ? fromPaiement(paiement) : emptyPaiementForm(todayIso());
  const [form, setForm] = useState<PaiementFormState>(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(initial, form));
  const [error, setError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  // Set synchronously on the first tap: a quick double tap must not record the payment twice.
  const submitting = useRef(false);
  const save = useSavePaiement();
  const remove = useDeletePaiement();
  const busy = save.isPending || remove.isPending;
  const bottomInset = useSafeAreaInsets().bottom;
  // The most this payment can be: what is still owed, plus itself when corrected.
  const maxMillimes = credit.resteMillimes + (paiement?.montantMillimes ?? 0);

  const update = (changes: Partial<PaiementFormState>) => setForm((current) => ({ ...current, ...changes }));

  const onSave = async () => {
    if (submitting.current) {
      return;
    }
    const result = toPaiementInput(form, maxMillimes);
    if (!result.ok) {
      setError(result.errors.montant);
      return;
    }
    submitting.current = true;
    setError(undefined);
    setSaveError(undefined);
    try {
      await save.mutateAsync({ creditId: credit.id, id: paiement?.id, input: result.input });
      allowLeave();
      navigation.goBack();
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  const onDelete = async () => {
    if (!paiement || submitting.current) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: 'Supprimer le paiement',
      message: MESSAGE_SUPPRIMER_PAIEMENT,
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    submitting.current = true;
    try {
      await remove.mutateAsync(paiement.id);
      allowLeave();
      navigation.goBack();
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <KeyboardAwareScreen>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.summary}>
          <Text style={styles.who}>
            {credit.contrepartieNom} · {sideLabel(credit.type)}
          </Text>
          <Text style={styles.reste}>Reste à payer : {formatDinars(credit.resteMillimes)}</Text>
          {paiement ? (
            <Text style={styles.muted}>Ce paiement : {formatDinars(paiement.montantMillimes)}</Text>
          ) : null}
        </View>

        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />

        <View style={styles.group}>
          <TextField
            label="Montant"
            value={form.montant}
            onChangeText={(montant) => update({ montant })}
            keyboardType="decimal-pad"
            suffix="DT"
            placeholder="Ex. : 700 ou 700,500"
            error={error}
            autoFocus={!paiement}
          />
          <View style={styles.chips}>
            <Chip icon="equal" label="Tout le reste" onPress={() => update({ montant: millimesToInput(maxMillimes) })} />
          </View>
        </View>

        <TextField
          label="Note (facultatif)"
          value={form.note}
          onChangeText={(note) => update({ note })}
          placeholder="Ex. : espèces, chèque"
          multiline
        />

        {saveError ? <ErrorText message={saveError} /> : null}

        <BigButton icon="content-save-outline" label="Enregistrer" onPress={onSave} disabled={busy} />
        {paiement ? (
          <BigButton icon="delete-outline" variant="danger" label="Supprimer ce paiement" onPress={onDelete} disabled={busy} />
        ) : null}
      </ScrollView>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  summary: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.xs,
  },
  who: { fontSize: fontSize.body, fontWeight: '700', color: colors.text },
  reste: { fontSize: fontSize.body, fontWeight: '600', color: colors.danger },
  muted: { fontSize: fontSize.label, color: colors.textMuted },
});
