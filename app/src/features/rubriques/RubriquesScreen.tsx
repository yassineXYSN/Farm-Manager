import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { ScreenFooter } from '../../components/ScreenFooter';
import { confirmDestructive } from '../../components/confirm';
import { EmptyState } from '../../components/EmptyState';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { SelectModal } from '../../components/SelectModal';
import { TextPromptModal } from '../../components/TextPromptModal';
import type { RubriqueAvecUsage, Sens } from '../../db/rubriques';
import { plural } from '../../db/validate';
import { colors, fonts, fontSize, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { messageFusionnerRubrique, messageSupprimerRubrique } from '../caisses/messages';
import {
  useCreateRubrique,
  useDeleteRubrique,
  useMergeRubrique,
  useRenameRubrique,
  useRubriquesAvecUsage,
} from '../caisses/queries';

const SENS_LABEL: Record<Sens, string> = { depense: 'Dépense', entree: 'Entrée', les_deux: 'Dépense et entrée' };

const SENS_OPTIONS: { value: Sens; label: string }[] = [
  { value: 'depense', label: 'Dépense' },
  { value: 'entree', label: 'Entrée' },
  { value: 'les_deux', label: 'Les deux' },
];

const usageLabel = (n: number) => (n === 0 ? 'Pas utilisée' : `${plural(n, 'opération')}`);

// Only one sheet or dialog is open at a time.
type Step = 'actions' | 'rename' | 'merge' | 'create' | null;

export function RubriquesScreen() {
  const rubriques = useRubriquesAvecUsage();
  const create = useCreateRubrique();
  const rename = useRenameRubrique();
  const merge = useMergeRubrique();
  const remove = useDeleteRubrique();
  const [step, setStep] = useState<Step>(null);
  const [selected, setSelected] = useState<RubriqueAvecUsage | null>(null);
  const [sens, setSens] = useState<Sens>('depense');
  const [promptError, setPromptError] = useState<string>();
  // Set synchronously on the first tap: a quick double tap on "Ajouter" or
  // "Renommer" must not run twice (the second would fail with "existe déjà").
  const acting = useRef(false);

  if (rubriques.isPending) {
    return <Loading />;
  }
  const all = rubriques.data ?? [];

  const close = () => {
    setStep(null);
    setPromptError(undefined);
  };

  const fail = (e: unknown) => Alert.alert('Rubriques', errorMessage(e));

  const onAction = async (action: string) => {
    if (!selected) {
      return;
    }
    if (action === 'rename' || action === 'merge') {
      setStep(action);
      return;
    }
    setStep(null);
    const confirmed = await confirmDestructive({
      title: 'Supprimer la rubrique',
      message: messageSupprimerRubrique(selected.nom, selected.nbOperations),
      confirmLabel: 'Supprimer',
    });
    if (confirmed) {
      remove.mutateAsync(selected.id).catch(fail);
    }
  };

  const onMergeInto = async (key: string) => {
    const into = all.find((rubrique) => String(rubrique.id) === key);
    setStep(null);
    if (!selected || !into) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: 'Fusionner',
      message: messageFusionnerRubrique(selected.nom, into.nom, selected.nbOperations),
      confirmLabel: 'Fusionner',
    });
    if (confirmed) {
      merge.mutateAsync({ fromId: selected.id, intoId: into.id }).catch(fail);
    }
  };

  const once = async (task: () => Promise<unknown>) => {
    if (acting.current) {
      return;
    }
    acting.current = true;
    try {
      await task();
      close();
    } catch (e) {
      setPromptError(errorMessage(e));
    } finally {
      acting.current = false;
    }
  };

  const onRename = (nom: string) => {
    if (selected) {
      void once(() => rename.mutateAsync({ id: selected.id, nom }));
    }
  };

  const onCreate = (nom: string) => {
    void once(() => create.mutateAsync({ nom, sens }));
  };

  return (
    <View style={styles.screen}>
      <FlatList
        data={all}
        keyExtractor={(rubrique) => String(rubrique.id)}
        ListHeaderComponent={
          <>
            <Text style={styles.intro}>
              Touchez une rubrique pour la renommer, la fusionner avec une autre ou la supprimer. Les opérations ne sont
              jamais supprimées avec une rubrique.
            </Text>
            {rubriques.isError ? (
              <View style={styles.error}>
                <ErrorText message={errorMessage(rubriques.error)} />
              </View>
            ) : null}
          </>
        }
        // An empty state under a loading error would claim there is nothing.
        ListEmptyComponent={
          rubriques.isError ? null : (
            <EmptyState
              icon="tag-off-outline"
              title="Aucune rubrique"
              message="Ajoutez-en une avec « Nouvelle rubrique », par exemple Mazout ou Manœuvre."
            />
          )
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              setSelected(item);
              setStep('actions');
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.rowText}>
              <Text style={styles.nom}>{item.nom}</Text>
              <Text style={styles.detail}>
                {SENS_LABEL[item.sens]} · {usageLabel(item.nbOperations)}
              </Text>
            </View>
            <MaterialCommunityIcons name="dots-vertical" size={24} color={colors.textMuted} />
          </Pressable>
        )}
      />
      <ScreenFooter>
        <BigButton
          icon="plus"
          label="Nouvelle rubrique"
          onPress={() => {
            setSens('depense');
            setStep('create');
          }}
        />
      </ScreenFooter>

      <SelectModal
        visible={step === 'actions'}
        title={selected?.nom ?? ''}
        options={[
          { key: 'rename', label: 'Renommer' },
          { key: 'merge', label: 'Fusionner avec une autre rubrique…', sublabel: "Ses opérations passent dans l'autre" },
          { key: 'delete', label: 'Supprimer', danger: true },
        ]}
        onSelect={onAction}
        onClose={close}
      />
      <SelectModal
        visible={step === 'merge'}
        title={`Fusionner « ${selected?.nom ?? ''} » dans…`}
        options={all
          .filter((rubrique) => rubrique.id !== selected?.id)
          .map((rubrique) => ({ key: String(rubrique.id), label: rubrique.nom, sublabel: usageLabel(rubrique.nbOperations) }))}
        emptyText="Aucune autre rubrique. Créez-en une avec « Nouvelle rubrique », puis fusionnez."
        onSelect={onMergeInto}
        onClose={close}
      />
      <TextPromptModal
        visible={step === 'rename'}
        title="Renommer la rubrique"
        label="Nouveau nom"
        initialValue={selected?.nom}
        confirmLabel="Renommer"
        onConfirm={onRename}
        onClose={close}
        error={promptError}
        busy={rename.isPending}
      />
      <TextPromptModal
        visible={step === 'create'}
        title="Nouvelle rubrique"
        label="Nom"
        confirmLabel="Ajouter"
        onConfirm={onCreate}
        onClose={close}
        error={promptError}
        busy={create.isPending}
      >
        <Text style={styles.label}>Utilisée pour</Text>
        <SegmentedSwitch options={SENS_OPTIONS} value={sens} onChange={setSens} />
      </TextPromptModal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  intro: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21, padding: spacing.md },
  error: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.surfacePressed },
  rowText: { flex: 1, gap: 2 },
  nom: { fontFamily: fonts.semibold, fontSize: fontSize.body, color: colors.text },
  detail: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.textMuted },
  separator: { height: 1, backgroundColor: colors.border },
  label: { fontFamily: fonts.semibold, fontSize: fontSize.label, color: colors.text },
});
