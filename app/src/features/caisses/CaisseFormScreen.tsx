import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { FormScroll } from '../../components/FormScroll';
import { PiedFormulaire } from '../../components/formulaire';
import { PickerField } from '../../components/PickerField';
import { SelectModal } from '../../components/SelectModal';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { CaisseResume } from '../../db/caisses';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { field } from '../../components/fieldStyles';
import { colors, spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { messageSupprimerCaisse } from './messages';
import { useCaisse, useCaisses, useDeleteCaisse, useSaveCaisse } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'CaisseForm'>;

export function CaisseFormScreen({ navigation, route }: Props) {
  const { caisseId } = route.params;
  const caisse = useCaisse(caisseId);
  const caisses = useCaisses();
  // Once loaded, keep the caisse even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<CaisseResume | null>(null);
  if (caisse.data) {
    loaded.current = caisse.data;
  }

  if ((caisseId !== undefined && caisse.isPending) || caisses.isPending) {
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
  return <CaisseForm caisse={loaded.current} caisses={caisses.data ?? []} navigation={navigation} />;
}

function CaisseForm({ caisse, caisses, navigation }: { caisse: CaisseResume | null; caisses: CaisseResume[]; navigation: Props['navigation'] }) {
  const globales = caisses.filter((c) => c.globale && c.id !== caisse?.id);
  const autres = caisses.filter((c) => !c.globale && c.id !== caisse?.id);
  // A new caisse starts under the global caisse when there is only one, as before: one tap to change.
  const groupeInitial = caisse ? caisse.groupeId : globales.length === 1 ? globales[0].id : null;
  const membresInitiaux = caisse ? autres.filter((c) => c.groupeId === caisse.id).map((c) => c.id) : [];
  const cle = (ids: number[]) => [...ids].sort((a, b) => a - b).join(',');
  const [nom, setNom] = useState(caisse?.nom ?? '');
  const [description, setDescription] = useState(caisse?.description ?? '');
  const [globale, setGlobale] = useState(caisse?.globale ?? false);
  const [aPart, setAPart] = useState(caisse?.aPart ?? false);
  const [groupeId, setGroupeId] = useState<number | null>(groupeInitial);
  const [membres, setMembres] = useState<number[]>(membresInitiaux);
  const [choixGroupe, setChoixGroupe] = useState(false);
  const allowLeave = useConfirmLeave(
    hasUnsavedChanges(
      {
        nom: caisse?.nom ?? '',
        description: caisse?.description ?? '',
        globale: caisse?.globale ?? false,
        aPart: caisse?.aPart ?? false,
        groupeId: groupeInitial,
        membres: cle(membresInitiaux),
      },
      { nom, description, globale, aPart, groupeId, membres: cle(membres) },
    ),
  );
  const [error, setError] = useState<string>();
  const save = useSaveCaisse();
  const remove = useDeleteCaisse();
  const busy = save.isPending || remove.isPending;

  const onSave = async () => {
    setError(undefined);
    try {
      const id = await save.mutateAsync({ id: caisse?.id, input: { nom, description, globale, aPart, groupeId, membres: globale ? membres : undefined } });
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
      <FormScroll>
        <TextField
          label="Nom de la caisse"
          value={nom}
          onChangeText={setNom}
          placeholder="Ex. : Céréales, Élevage, Maraîchage"
          autoFocus={!caisse}
        />
        <TextField
          label="Description (facultatif)"
          value={description}
          onChangeText={setDescription}
          placeholder="Ex. : Saison 2026-2027"
          multiline
        />
        <Option
          titre="Caisse globale"
          aide="Là où arrive l'argent mis dans l'exploitation (« Alimentation caisse ») : elle reçoit les entrées, les caisses rattachées notent leurs dépenses. Elle a son bilan : reste, parts des associés. Vous pouvez en avoir plusieurs."
          valeur={globale}
          onChange={(valeur) => {
            setGlobale(valeur);
            if (valeur) {
              setAPart(false);
            }
          }}
        />
        {globale && autres.length > 0 ? (
          <View style={styles.membres}>
            <Text style={field.label}>Caisses rattachées</Text>
            <Text style={field.aide}>
              Leurs dépenses comptent dans le bilan de cette caisse. Une caisse déjà rattachée à une autre change de bilan, avec tout son historique.
            </Text>
            {autres.map((c) => {
              const ailleurs = c.groupeId !== null && c.groupeId !== caisse?.id ? caisses.find((g) => g.id === c.groupeId) : undefined;
              return (
                <Option
                  key={c.id}
                  titre={c.nom}
                  aide={ailleurs ? `Rattachée à « ${ailleurs.nom} »` : 'Pas encore rattachée'}
                  valeur={membres.includes(c.id)}
                  onChange={(valeur) => setMembres(valeur ? [...membres, c.id] : membres.filter((id) => id !== c.id))}
                />
              );
            })}
          </View>
        ) : null}
        {!globale && globales.length > 0 ? (
          <>
            <PickerField
              label="Rattachée à la caisse globale"
              value={globales.find((g) => g.id === groupeId)?.nom ?? 'Aucune'}
              empty={groupeId === null}
              onPress={() => setChoixGroupe(true)}
            />
            <Text style={field.aide}>Ses dépenses comptent dans le bilan de cette caisse, qui seule reçoit les entrées. Sans caisse globale, elle reçoit ses propres entrées.</Text>
            <SelectModal
              visible={choixGroupe}
              title="Caisse globale"
              selectedKey={groupeId === null ? '' : String(groupeId)}
              options={[{ key: '', label: 'Aucune' }, ...globales.map((g) => ({ key: String(g.id), label: g.nom }))]}
              onSelect={(key) => {
                setGroupeId(key === '' ? null : Number(key));
                setChoixGroupe(false);
              }}
              onClose={() => setChoixGroupe(false)}
            />
          </>
        ) : null}
        {globale ? null : (
          <Option
            titre="Caisse à part"
            aide="Payée avec le même argent, mais hors du bénéfice du projet (par exemple SGR ou SICEB). Elle est déduite après le reste."
            valeur={aPart}
            onChange={setAPart}
          />
        )}
        {caisse ? (
          <BigButton compact icon="delete-outline" variant="danger" label="Supprimer la caisse" onPress={onDelete} disabled={busy} />
        ) : null}
      </FormScroll>
      <PiedFormulaire onEnregistrer={onSave} occupe={busy} erreur={error} />
    </KeyboardAwareScreen>
  );
}

/** A labelled on/off choice with a line of explanation. */
function Option({ titre, aide, valeur, onChange }: { titre: string; aide: string; valeur: boolean; onChange: (valeur: boolean) => void }) {
  return (
    <View style={styles.option}>
      <View style={styles.optionTexte}>
        <Text style={field.label}>{titre}</Text>
        <Text style={field.aide}>{aide}</Text>
      </View>
      <Switch
        value={valeur}
        onValueChange={onChange}
        accessibilityLabel={titre}
        trackColor={{ false: colors.border, true: colors.accent }}
        thumbColor={colors.text}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  optionTexte: { flex: 1, gap: 2 },
  membres: { gap: spacing.sm },
});
