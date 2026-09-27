import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { confirmDestructive } from '../../components/confirm';
import { ErrorText } from '../../components/ErrorText';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { CaisseResume } from '../../db/caisses';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { messageSupprimerCaisse } from './messages';
import { useCaisse, useDeleteCaisse, useSaveCaisse } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'CaisseForm'>;

export function CaisseFormScreen({ navigation, route }: Props) {
  const { caisseId } = route.params;
  const caisse = useCaisse(caisseId);
  // Once loaded, keep the caisse even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<CaisseResume | null>(null);
  if (caisse.data) {
    loaded.current = caisse.data;
  }

  if (caisseId !== undefined && caisse.isPending) {
    return <Loading />;
  }
  if (caisseId !== undefined && !loaded.current) {
    // Never fall back to an empty "new caisse" form while editing.
    return (
      <RecordUnavailable
        missingTitle="Cette caisse n'existe plus"
        missingMessage="Elle a été supprimée."
        error={caisse.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  // Mounted once the caisse is known, so the fields start from its values.
  return <CaisseForm caisse={loaded.current} navigation={navigation} />;
}

function CaisseForm({ caisse, navigation }: { caisse: CaisseResume | null; navigation: Props['navigation'] }) {
  const [nom, setNom] = useState(caisse?.nom ?? '');
  const [description, setDescription] = useState(caisse?.description ?? '');
  const allowLeave = useConfirmLeave(
    hasUnsavedChanges({ nom: caisse?.nom ?? '', description: caisse?.description ?? '' }, { nom, description }),
  );
  const [error, setError] = useState<string>();
  const save = useSaveCaisse();
  const remove = useDeleteCaisse();
  const busy = save.isPending || remove.isPending;

  const onSave = async () => {
    setError(undefined);
    try {
      const id = await save.mutateAsync({ id: caisse?.id, input: { nom, description } });
      allowLeave();
      if (caisse) {
        navigation.goBack();
      } else {
        navigation.replace('CaisseDetail', { caisseId: id });
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onDelete = async () => {
    if (!caisse) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: 'Supprimer la caisse',
      message: messageSupprimerCaisse(caisse.nom, caisse.nbOperations),
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    try {
      await remove.mutateAsync(caisse.id);
      allowLeave();
      navigation.popToTop();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <KeyboardAwareScreen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextField
          label="Nom de la caisse"
          value={nom}
          onChangeText={setNom}
          placeholder="Ex. : Céréales, Vignes"
          autoFocus={!caisse}
        />
        <TextField
          label="Description (facultatif)"
          value={description}
          onChangeText={setDescription}
          placeholder="Ex. : Saison 2026-2027"
          multiline
        />
        {error ? <ErrorText message={error} /> : null}
        <BigButton icon="content-save-outline" label="Enregistrer" onPress={onSave} disabled={busy} />
        {caisse ? (
          <BigButton
            icon="delete-outline"
            variant="danger"
            label="Supprimer la caisse"
            onPress={onDelete}
            disabled={busy}
          />
        ) : null}
      </ScrollView>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
});
