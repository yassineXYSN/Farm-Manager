import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ErrorText } from '../../components/ErrorText';
import { SelectModal, type SelectOption } from '../../components/SelectModal';
import type { Rubrique } from '../../db/rubriques';
import { colors, fonts, fontSize, minTouchSize, radii, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';

// undefined = every rubrique (filter only), null = "sans rubrique".
export type RubriqueChoice = number | null | undefined;

const ALL = 'all';
const NONE = 'none';

const keyOf = (choice: RubriqueChoice) => (choice === undefined ? ALL : choice === null ? NONE : String(choice));
const choiceOf = (key: string): RubriqueChoice => (key === ALL ? undefined : key === NONE ? null : Number(key));

interface Props {
  visible: boolean;
  title: string;
  rubriques: Rubrique[];
  selected: RubriqueChoice;
  /** filter = "Toutes les rubriques" / "Sans rubrique" first; form = "Aucune" first, plus add/manage. */
  mode: 'filter' | 'form';
  onSelect: (choice: RubriqueChoice) => void;
  onClose: () => void;
  /** Form mode: creates a rubrique with this name; the caller selects it. */
  onCreate?: (nom: string) => Promise<void>;
  /** Form mode: opens the Rubriques screen. */
  onManage?: () => void;
}

export function RubriquePicker({ visible, title, rubriques, selected, mode, onSelect, onClose, onCreate, onManage }: Props) {
  const options: SelectOption[] = [
    ...(mode === 'filter'
      ? [
          { key: ALL, label: 'Toutes les rubriques' },
          { key: NONE, label: 'Sans rubrique' },
        ]
      : [{ key: NONE, label: 'Aucune rubrique' }]),
    ...rubriques.map((rubrique) => ({ key: String(rubrique.id), label: rubrique.nom })),
  ];
  return (
    <SelectModal
      visible={visible}
      title={title}
      options={options}
      selectedKey={keyOf(selected)}
      onSelect={(key) => onSelect(choiceOf(key))}
      onClose={onClose}
      footer={mode === 'form' && onCreate ? <NewRubrique onCreate={onCreate} onManage={onManage} /> : undefined}
    />
  );
}

function NewRubrique({ onCreate, onManage }: { onCreate: (nom: string) => Promise<void>; onManage?: () => void }) {
  const [nom, setNom] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // Set synchronously: a quick double tap on "Ajouter" must not create twice.
  const adding = useRef(false);

  const add = async () => {
    if (adding.current) {
      return;
    }
    adding.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await onCreate(nom);
      setNom('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      adding.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={styles.footer}>
      <Text style={styles.label}>Nouvelle rubrique</Text>
      <View style={styles.row}>
        <TextInput
          accessibilityLabel="Nom de la nouvelle rubrique"
          style={styles.input}
          value={nom}
          onChangeText={setNom}
          placeholder="Ex. : Gasoil tracteur"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          onSubmitEditing={add}
        />
        <Pressable
          onPress={add}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.add, pressed && styles.addPressed, busy && styles.disabled]}
        >
          <Text style={styles.addLabel}>Ajouter</Text>
        </Pressable>
      </View>
      {error ? <ErrorText message={error} /> : null}
      {onManage ? (
        <Pressable onPress={onManage} accessibilityRole="link" style={styles.manage}>
          <Text style={styles.manageLabel}>Gérer les rubriques (renommer, fusionner, supprimer)</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  label: { fontFamily: fonts.semibold, fontSize: fontSize.label, color: colors.text },
  row: { flexDirection: 'row', gap: spacing.sm },
  input: {
    fontFamily: fonts.regular,
    flex: 1,
    minHeight: minTouchSize,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    fontSize: fontSize.body,
    color: colors.text },
  add: {
    minHeight: minTouchSize,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.primary,
  },
  addPressed: { backgroundColor: colors.primaryPressed },
  disabled: { opacity: 0.5 },
  addLabel: { fontFamily: fonts.semibold, fontSize: fontSize.body, color: colors.onPrimary },
  manage: { minHeight: 44, justifyContent: 'center' },
  manageLabel: { fontFamily: fonts.regular, fontSize: fontSize.label, color: colors.primary, textDecorationLine: 'underline' },
});
