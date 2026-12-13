import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type ScrollView, type TextInput } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { confirmDestructive } from '../../components/confirm';
import { DateField } from '../../components/DateField';
import { FormScroll } from '../../components/FormScroll';
import { Choix, Enregistre, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { OptionalDateField } from '../../components/OptionalDateField';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { Vente } from '../../db/ventes';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors, fonts, fontSize, radii, spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { MODES } from '../rapide/AjoutVenteScreen';
import { messageSupprimerVente } from './messages';
import { useClients, useDeleteVente, useReadVente, useSaveVente, useVente } from './queries';
import {
  emptyVenteForm,
  fromVente,
  nextVenteAfterSave,
  toVenteInput,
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

function VenteForm({ siteId, original, initial, navigation }: FormProps) {
  const [form, setForm] = useState(initial);
  // What the form started from, or was reset to by "ajouter une autre".
  const [baseline, setBaseline] = useState(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(baseline, form));
  const [errors, setErrors] = useState<VenteFormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const montantCredit = useRef<TextInput>(null);
  // Set synchronously on the first tap: React Query reports "pending" a tick
  // later, and a quick double tap must not save the sale twice.
  const submitting = useRef(false);
  const save = useSaveVente();
  const remove = useDeleteVente();
  const clients = useClients();
  const readVente = useReadVente();
  const busy = save.isPending || remove.isPending;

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
        const credit = result.input.montantCreditMillimes ?? 0;
        setForm(next);
        setBaseline(next);
        setMessage(
          `Vente de ${formatDinars(result.input.montantMillimes)} enregistrée` +
            (credit > 0 ? ` — ${result.input.clientNom} doit ${formatDinars(credit)}.` : '. Saisissez la suivante.'),
        );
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
      <FormScroll ref={scroll}>
        <Enregistre message={message} />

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

        <Choix options={MODES} valeur={form.mode} onChoix={(mode) => update({ mode })} />

        {credit ? (
          <>
            <AutoCompleteField
              label="Client"
              value={form.clientNom}
              onChangeText={(clientNom) => update({ clientNom })}
              options={clients.data ?? []}
              creatable
              placeholder="Qui achète à crédit"
              autoCapitalize="words"
              error={errors.clientNom}
              onNext={() => montantCredit.current?.focus()}
            />

            <View style={styles.group}>
              <TextField
                ref={montantCredit}
                label="Montant à crédit"
                value={form.montantCredit}
                onChangeText={(valeur) => update({ montantCredit: valeur })}
                keyboardType="decimal-pad"
                suffix="DT"
                amount={false}
                placeholder="Ce qui reste à payer"
                error={errors.montantCredit}
              />
              <View style={styles.chips}>
                <Chip icon="equal" label="Tout à crédit" onPress={() => update({ montantCredit: form.montant })} />
              </View>
            </View>

            <OptionalDateField
              label="À payer avant le (facultatif)"
              value={form.dateEcheance}
              onChange={(dateEcheance) => update({ dateEcheance })}
            />
          </>
        ) : null}

        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />

        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} multiline />

        {/* What is owed on the saved sale; hidden once switched to Comptant, which would contradict it. */}
        {credit && original && original.creditId !== null ? (
          <CreditState vente={original} onOpen={(creditId) => navigation.navigate('CreditDetail', { creditId })} />
        ) : null}

        {original ? (
          <BigButton compact icon="delete-outline" variant="danger" label="Supprimer la vente" onPress={onDelete} disabled={busy} />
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
        <BigButton compact variant="secondary" icon="handshake-outline" label="Voir le crédit" onPress={() => onOpen(creditId)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs + 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  creditState: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    padding: spacing.md - 4,
    gap: spacing.sm,
  },
  creditStateText: { fontFamily: fonts.semibold, fontSize: fontSize.label, color: colors.danger },
});
