import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { confirmDestructive } from '../../components/confirm';
import { DateField } from '../../components/DateField';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { PickerField } from '../../components/PickerField';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { TextField } from '../../components/TextField';
import type { Rubrique } from '../../db/rubriques';
import type { Transaction } from '../../db/transactions';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors, fontSize, radius, spacing } from '../../theme';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { pickPhoto } from '../../utils/photos';
import { suggestions } from '../../utils/suggestions';
import {
  useApporteurs,
  useCreateRubrique,
  useDeleteTransaction,
  useLastEntryKind,
  useRubriques,
  useSaveTransaction,
  useTransaction,
} from './queries';
import { RubriquePicker } from './RubriquePicker';
import {
  dropMissingRubrique,
  emptyTransactionForm,
  fromTransaction,
  nextAfterSave,
  rubriquesPour,
  switchType,
  toTransactionInput,
  type TransactionFormState,
  type TypeOperation,
} from './transactionForm';

type Props = NativeStackScreenProps<RootStackParamList, 'TransactionForm'>;

export function TransactionFormScreen({ navigation, route }: Props) {
  const { caisseId, transactionId } = route.params;
  const editing = transactionId !== undefined;
  const existing = useTransaction(transactionId);
  const lastKind = useLastEntryKind(caisseId);
  const rubriques = useRubriques(caisseId);
  // Once loaded, keep the entry even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<Transaction | null>(null);
  if (existing.data) {
    loaded.current = existing.data;
  }

  if ((editing ? existing.isPending : lastKind.isPending) || rubriques.isPending) {
    return <Loading />;
  }
  if (editing && !loaded.current) {
    return (
      <View style={styles.screen}>
        <EmptyState icon="file-remove-outline" title="Cette opération n'existe plus" message="Elle a été supprimée." />
        <View style={styles.content}>
          <BigButton label="Retour" onPress={() => navigation.goBack()} />
        </View>
      </View>
    );
  }
  const original = loaded.current;
  const initial = original ? fromTransaction(original) : emptyTransactionForm(lastKind.data ?? 'depense', todayIso());
  // Mounted once everything is known, so the fields start from the right values.
  return (
    <TransactionForm
      caisseId={caisseId}
      original={original}
      initial={initial}
      rubriques={rubriques.data ?? []}
      navigation={navigation}
    />
  );
}

interface FormProps {
  caisseId: number;
  original: Transaction | null;
  initial: TransactionFormState;
  rubriques: Rubrique[];
  navigation: Props['navigation'];
}

const TYPES: { value: TypeOperation; label: string; color: string }[] = [
  { value: 'depense', label: 'Dépense', color: colors.danger },
  { value: 'entree', label: 'Entrée', color: colors.success },
];

function TransactionForm({ caisseId, original, initial, rubriques, navigation }: FormProps) {
  const [form, setForm] = useState(initial);
  // What the form started from, or was reset to by "ajouter une autre".
  const [baseline, setBaseline] = useState(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(baseline, form));
  const [montantError, setMontantError] = useState<string>();
  const [saveError, setSaveError] = useState<string>();
  const [savedMessage, setSavedMessage] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const scroll = useRef<ScrollView>(null);
  // Set synchronously on the first tap: React Query reports "pending" a tick
  // later, and a quick double tap must not save the entry twice.
  const submitting = useRef(false);
  const save = useSaveTransaction();
  const remove = useDeleteTransaction();
  const createRubrique = useCreateRubrique();
  const apporteurs = useApporteurs();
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

  const update = (changes: Partial<TransactionFormState>) => setForm((current) => ({ ...current, ...changes }));

  // The rubriques list refreshes after any change made from "Gérer les rubriques".
  useEffect(() => {
    setForm((current) => dropMissingRubrique(current, rubriques));
  }, [rubriques]);

  const offered = rubriquesPour(rubriques, form.type);
  const selectedRubrique = rubriques.find((rubrique) => rubrique.id === form.rubriqueId);
  // An entry keeps showing its rubrique even if it no longer fits its side.
  const pickerRubriques = selectedRubrique && !offered.includes(selectedRubrique) ? [selectedRubrique, ...offered] : offered;
  const rubriqueLabel =
    form.rubriqueId === null ? 'Aucune rubrique' : (selectedRubrique?.nom ?? original?.rubriqueNom ?? 'Rubrique');

  const onSave = async (another: boolean) => {
    if (submitting.current) {
      return;
    }
    const result = toTransactionInput(form);
    if (!result.ok) {
      setMontantError(result.errors.montant);
      scroll.current?.scrollTo({ y: 0, animated: true });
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
        const next = nextAfterSave(form);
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

  const takePhoto = async (source: 'camera' | 'galerie') => {
    const uri = await pickPhoto(source);
    if (uri) {
      update({ photoUri: uri });
    }
  };

  return (
    <KeyboardAwareScreen>
      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]}
        keyboardShouldPersistTaps="handled"
      >
        {savedMessage ? (
          <Text style={styles.saved} accessibilityLiveRegion="polite">
            Opération enregistrée. Vous pouvez saisir la suivante.
          </Text>
        ) : null}

        <SegmentedSwitch options={TYPES} value={form.type} onChange={(type) => setForm(switchType(form, type, rubriques))} />

        <TextField
          label="Montant"
          value={form.montant}
          onChangeText={(montant) => update({ montant })}
          keyboardType="decimal-pad"
          suffix="DT"
          placeholder="Ex. : 1500 ou 1500,250"
          error={montantError}
          autoFocus={!original}
        />

        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />

        <TextField
          label="Désignation"
          value={form.designation}
          onChangeText={(designation) => update({ designation })}
          placeholder={form.type === 'depense' ? 'Ex. : Gasoil tracteur' : "Ex. : Versement d'Amine"}
        />

        <PickerField
          label="Rubrique"
          value={rubriqueLabel}
          empty={form.rubriqueId === null}
          onPress={() => setPickerOpen(true)}
        />

        {form.type === 'entree' ? (
          <View style={styles.group}>
            <TextField
              label="Apporteur (qui a mis l'argent)"
              value={form.apporteur}
              onChangeText={(apporteur) => update({ apporteur })}
              autoCapitalize="words"
            />
            <View style={styles.chips}>
              {suggestions(apporteurs.data ?? [], form.apporteur).map((nom) => (
                <Chip key={nom} label={nom} icon="account-outline" onPress={() => update({ apporteur: nom })} />
              ))}
            </View>
          </View>
        ) : null}

        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} multiline />

        <View style={styles.group}>
          <Text style={styles.label}>Photo du reçu (facultatif)</Text>
          {form.photoUri ? (
            <View style={styles.photoRow}>
              <Pressable onPress={() => setViewerOpen(true)} accessibilityRole="imagebutton" accessibilityLabel="Voir la photo en grand">
                <Image source={{ uri: form.photoUri }} style={styles.thumbnail} />
              </Pressable>
              <Chip icon="close" label="Retirer la photo" onPress={() => update({ photoUri: null })} />
            </View>
          ) : null}
          <View style={styles.chips}>
            <Chip icon="camera-outline" label={form.photoUri ? 'Reprendre' : 'Appareil photo'} onPress={() => takePhoto('camera')} />
            <Chip icon="image-outline" label="Galerie" onPress={() => takePhoto('galerie')} />
          </View>
        </View>

        {saveError ? <ErrorText message={saveError} /> : null}

        <BigButton icon="content-save-outline" label="Enregistrer" onPress={() => onSave(false)} disabled={busy} />
        {original ? (
          <BigButton icon="delete-outline" variant="danger" label="Supprimer l'opération" onPress={onDelete} disabled={busy} />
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

      <RubriquePicker
        visible={pickerOpen}
        title="Rubrique"
        mode="form"
        rubriques={pickerRubriques}
        selected={form.rubriqueId}
        onSelect={(rubriqueId) => {
          update({ rubriqueId: rubriqueId ?? null });
          setPickerOpen(false);
        }}
        onClose={() => setPickerOpen(false)}
        onCreate={async (nom) => {
          const id = await createRubrique.mutateAsync({ nom, sens: form.type });
          update({ rubriqueId: id });
          setPickerOpen(false);
        }}
        onManage={() => {
          setPickerOpen(false);
          navigation.navigate('Rubriques');
        }}
      />

      <Modal visible={viewerOpen} animationType="fade" onRequestClose={() => setViewerOpen(false)} statusBarTranslucent>
        <View style={styles.viewer}>
          {form.photoUri ? <Image source={{ uri: form.photoUri }} style={styles.viewerImage} resizeMode="contain" /> : null}
          <View style={[styles.viewerFooter, { paddingBottom: spacing.xl + bottomInset }]}>
            <BigButton label="Fermer" variant="secondary" onPress={() => setViewerOpen(false)} />
          </View>
        </View>
      </Modal>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl },
  group: { gap: spacing.sm },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  saved: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.success,
    backgroundColor: colors.selected,
    borderRadius: radius,
    padding: spacing.md,
  },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumbnail: { width: 120, height: 160, borderRadius: radius, backgroundColor: colors.border },
  viewer: { flex: 1, backgroundColor: '#000000' },
  viewerImage: { flex: 1 },
  viewerFooter: { padding: spacing.md, paddingBottom: spacing.xl },
});
