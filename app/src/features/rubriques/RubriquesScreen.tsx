import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { EmptyState } from '../../components/EmptyState';
import { Loading } from '../../components/Loading';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { SelectModal } from '../../components/SelectModal';
import { TextPromptModal } from '../../components/TextPromptModal';
import type { RubriqueAvecUsage, Sens } from '../../db/rubriques';
import { plural } from '../../db/validate';
import { colors, fontSize, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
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
      message:
        selected.nbOperations > 0
          ? `Supprimer « ${selected.nom} » ? Ses ${plural(selected.nbOperations, 'opération')} resteront, sans rubrique.`
          : `Supprimer « ${selected.nom} » ?`,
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
      message:
        selected.nbOperations > 0
          ? `Les ${plural(selected.nbOperations, 'opération')} de « ${selected.nom} » passeront dans « ${into.nom} », puis « ${selected.nom} » sera supprimée.`
          : `« ${selected.nom} » sera supprimée et remplacée par « ${into.nom} ».`,
      confirmLabel: 'Fusionner',
    });
    if (confirmed) {
      merge.mutateAsync({ fromId: selected.id, intoId: into.id }).catch(fail);
    }
  };

  const onRename = async (nom: string) => {
    if (!selected) {
      return;
    }
    try {
      await rename.mutateAsync({ id: selected.id, nom });
      close();
    } catch (e) {
      setPromptError(errorMessage(e));
    }
  };

  const onCreate = async (nom: string) => {
    try {
      await create.mutateAsync({ nom, sens });
      close();
    } catch (e) {
      setPromptError(errorMessage(e));
    }
  };

  return (
    <View style={styles.screen}>
      <FlatList
        data={all}
        keyExtractor={(rubrique) => String(rubrique.id)}
        ListHeaderComponent={
          <Text style={styles.intro}>
            Touchez une rubrique pour la renommer, la fusionner avec une autre ou la supprimer. Les opérations ne sont
            jamais supprimées avec une rubrique.
          </Text>
        }
        ListEmptyComponent={<EmptyState icon="tag-off-outline" title="Aucune rubrique" />}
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
      <View style={styles.footer}>
        <BigButton
          icon="plus"
          label="Nouvelle rubrique"
          onPress={() => {
            setSens('depense');
            setStep('create');
          }}
        />
      </View>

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
  intro: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21, padding: spacing.md },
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
  nom: { fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  detail: { fontSize: fontSize.label, color: colors.textMuted },
  separator: { height: 1, backgroundColor: colors.border },
  label: { fontSize: fontSize.label, fontWeight: '600', color: colors.text },
  footer: { padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
});
