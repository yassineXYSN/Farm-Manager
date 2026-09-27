import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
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
import type { Vente } from '../../db/ventes';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors, fontSize, radius, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { suggestions } from '../../utils/suggestions';
import { messageSupprimerVente } from './messages';
import { useClients, useDeleteVente, useReadVente, useSaveVente, useVente } from './queries';
import {
  emptyVenteForm,
  fromVente,
  nextVenteAfterSave,
  toVenteInput,
  type ModePaiement,
  type VenteFormErrors,
  type VenteFormState,
} from './venteForm';

type Props = NativeStackScreenProps<RootStackParamList, 'VenteForm'>;

export function VenteFormScreen({ navigation, route }: Props) {
  const { siteId, venteId } = route.params;
  const editing = venteId !== undefined;
  const existing = useVente(venteId);
  // Once loaded, keep the sale even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<Vente | null>(null);
  if (existing.data) {
    loaded.current = existing.data;
  }

  if (editing && existing.isPending) {
    return <Loading />;
  }
  if (editing && !loaded.current) {
    return (
      <RecordUnavailable
        missingTitle="Cette vente n'existe plus"
        missingMessage="Elle a été supprimée."
        error={existing.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const original = loaded.current;
  const initial = original ? fromVente(original) : emptyVenteForm(todayIso());
  // Mounted once the sale is known, so the fields start from its values.
  return <VenteForm siteId={siteId} original={original} initial={initial} navigation={navigation} />;
}

interface FormProps {
  siteId: number;
  original: Vente | null;
  initial: VenteFormState;
  navigation: Props['navigation'];
}

const MODES: { value: ModePaiement; label: string; color: string }[] = [
  { value: 'comptant', label: 'Comptant', color: colors.primary },
  { value: 'credit', label: 'À crédit', color: colors.danger },
];

function VenteForm({ siteId, original, initial, navigation }: FormProps) {
  const [form, setForm] = useState(initial);
  // What the form started from, or was reset to by "ajouter une autre".
  const [baseline, setBaseline] = useState(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(baseline, form));
  const [errors, setErrors] = useState<VenteFormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [savedMessage, setSavedMessage] = useState(false);
  const scroll = useRef<ScrollView>(null);
  // Set synchronously on the first tap: React Query reports "pending" a tick
  // later, and a quick double tap must not save the sale twice.
  const submitting = useRef(false);
  const save = useSaveVente();
  const remove = useDeleteVente();
  const clients = useClients();
  const readVente = useReadVente();
  const busy = save.isPending || remove.isPending;
  // Edge to edge: the last button must scroll clear of the system navigation bar.
  const bottomInset = useSafeAreaInsets().bottom;

  useEffect(() => {
    if (!savedMessage) {
      return;
    }
    const timer = setTimeout(() => setSavedMessage(false), 2500);
    return () => clearTimeout(timer);
  }, [savedMessage]);

  const update = (changes: Partial<VenteFormState>) => setForm((current) => ({ ...current, ...changes }));

  const onSave = async (another: boolean) => {
    if (submitting.current) {
      return;
    }
    const result = toVenteInput(form);
    if (!result.ok) {
      setErrors(result.errors);
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    submitting.current = true;
    setErrors({});
    setSaveError(undefined);
    try {
      await save.mutateAsync({ siteId, id: original?.id, input: result.input });
      if (another) {
        const next = nextVenteAfterSave(form);
        setForm(next);
        setBaseline(next);
        setSavedMessage(true);
        scroll.current?.scrollTo({ y: 0, animated: true });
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
    // Counted now, not when the form opened: repayments may have come in since.
    const current = (await readVente(original.id)) ?? original;
    const confirmed = await confirmDestructive({
      title: 'Supprimer la vente',
      message: messageSupprimerVente(current),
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

  const credit = form.mode === 'credit';

  return (
    <KeyboardAwareScreen>
      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]}
        keyboardShouldPersistTaps="handled"
      >
        {savedMessage ? (
          <Text style={styles.saved} accessibilityLiveRegion="polite">
            Vente enregistrée. Vous pouvez saisir la suivante.
          </Text>
        ) : null}

        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />

        <TextField
          label="Montant de la vente"
          value={form.montant}
          onChangeText={(montant) => update({ montant })}
          keyboardType="decimal-pad"
          suffix="DT"
          placeholder="Ex. : 5000 ou 5000,250"
          error={errors.montant}
          autoFocus={!original}
        />

        <SegmentedSwitch options={MODES} value={form.mode} onChange={(mode) => update({ mode })} />

        {credit ? (
          <>
            <View style={styles.group}>
              <TextField
                label="Montant à crédit"
                value={form.montantCredit}
                onChangeText={(montantCredit) => update({ montantCredit })}
                keyboardType="decimal-pad"
                suffix="DT"
                placeholder="Ce qui reste à payer"
                error={errors.montantCredit}
              />
              <View style={styles.chips}>
                <Chip icon="equal" label="Tout à crédit" onPress={() => update({ montantCredit: form.montant })} />
              </View>
            </View>

            <View style={styles.group}>
              <TextField
                label="Client"
                value={form.clientNom}
                onChangeText={(clientNom) => update({ clientNom })}
                placeholder="Qui achète à crédit"
                autoCapitalize="words"
                error={errors.clientNom}
              />
              <View style={styles.chips}>
                {suggestions(clients.data ?? [], form.clientNom).map((nom) => (
                  <Chip key={nom} label={nom} icon="account-outline" onPress={() => update({ clientNom: nom })} />
                ))}
              </View>
            </View>

            <OptionalDateField
              label="À payer avant le (facultatif)"
              value={form.dateEcheance}
              onChange={(dateEcheance) => update({ dateEcheance })}
            />
          </>
        ) : null}

        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} multiline />

        {/* What is owed on the saved sale; hidden once switched to Comptant, which would contradict it. */}
        {credit && original && original.creditId !== null ? (
          <CreditState vente={original} onOpen={(creditId) => navigation.navigate('CreditDetail', { creditId })} />
        ) : null}

        {saveError ? <ErrorText message={saveError} /> : null}

        <BigButton icon="content-save-outline" label="Enregistrer" onPress={() => onSave(false)} disabled={busy} />
        {original ? (
          <BigButton icon="delete-outline" variant="danger" label="Supprimer la vente" onPress={onDelete} disabled={busy} />
        ) : (
          <BigButton
            icon="content-save-move-outline"
            variant="secondary"
            label="Enregistrer et ajouter une autre"
            onPress={() => onSave(true)}
            disabled={busy}
          />
        )}
      </ScrollView>
    </KeyboardAwareScreen>
  );
}

/** What is still owed on the sale; repayments are recorded on its credit, in the Crédits screens. */
function CreditState({ vente, onOpen }: { vente: Vente; onOpen: (creditId: number) => void }) {
  const paye = vente.creditPayeMillimes ?? 0;
  const { creditId } = vente;
  return (
    <View style={styles.creditState}>
      <Text style={styles.creditStateText}>
        Reste à payer : {formatDinars(vente.creditResteMillimes ?? 0)}
        {paye > 0 ? ` · déjà remboursé : ${formatDinars(paye)}` : ''}
      </Text>
      {creditId !== null ? (
        <BigButton variant="secondary" icon="handshake-outline" label="Voir le crédit" onPress={() => onOpen(creditId)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  saved: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.success,
    backgroundColor: colors.selected,
    borderRadius: radius,
    padding: spacing.md,
  },
  creditState: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.md,
  },
  creditStateText: { fontSize: fontSize.body, fontWeight: '600', color: colors.danger },
});
