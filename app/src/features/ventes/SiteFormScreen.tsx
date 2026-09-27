import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { ErrorText } from '../../components/ErrorText';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { SiteInfo } from '../../db/ventes';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { spacing } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { messageSupprimerSite } from './messages';
import { useDeleteSite, useSaveSite, useSite } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'SiteForm'>;

export function SiteFormScreen({ navigation, route }: Props) {
  const { siteId } = route.params;
  const site = useSite(siteId);
  // Once loaded, keep the site even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<SiteInfo | null>(null);
  if (site.data) {
    loaded.current = site.data;
  }

  if (siteId !== undefined && site.isPending) {
    return <Loading />;
  }
  if (siteId !== undefined && !loaded.current) {
    // Never fall back to an empty "new site" form while editing.
    return (
      <RecordUnavailable
        missingTitle="Ce site n'existe plus"
        missingMessage="Il a été supprimé."
        error={site.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  // Mounted once the site is known, so the field starts from its name.
  return <SiteForm site={loaded.current} navigation={navigation} />;
}

function SiteForm({ site, navigation }: { site: SiteInfo | null; navigation: Props['navigation'] }) {
  const [nom, setNom] = useState(site?.nom ?? '');
  const allowLeave = useConfirmLeave(hasUnsavedChanges({ nom: site?.nom ?? '' }, { nom }));
  const [error, setError] = useState<string>();
  const save = useSaveSite();
  const remove = useDeleteSite();
  const busy = save.isPending || remove.isPending;

  const onSave = async () => {
    setError(undefined);
    try {
      const id = await save.mutateAsync({ id: site?.id, nom });
      allowLeave();
      if (site) {
        navigation.goBack();
      } else {
        navigation.replace('SiteDetail', { siteId: id });
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onDelete = async () => {
    if (!site) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: 'Supprimer le site',
      message: messageSupprimerSite(site.nom, site),
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    try {
      await remove.mutateAsync(site.id);
      allowLeave();
      navigation.popToTop();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <KeyboardAwareScreen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextField label="Nom du site" value={nom} onChangeText={setNom} placeholder="Ex. : Mehrine" autoFocus={!site} />
        {error ? <ErrorText message={error} /> : null}
        <BigButton icon="content-save-outline" label="Enregistrer" onPress={onSave} disabled={busy} />
        {site ? (
          <BigButton icon="delete-outline" variant="danger" label="Supprimer le site" onPress={onDelete} disabled={busy} />
        ) : null}
      </ScrollView>
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
});
