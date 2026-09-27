import { StyleSheet, View } from 'react-native';

import { colors, spacing } from '../theme';
import { errorMessage } from '../utils/errors';
import { BigButton } from './BigButton';
import { EmptyState } from './EmptyState';

interface Props {
  /** e.g. "Cette vente n'existe plus". */
  missingTitle: string;
  /** e.g. "Elle a été supprimée." */
  missingMessage: string;
  /** Set when reading it failed: says so, instead of claiming it is gone. */
  error?: unknown;
  onBack: () => void;
}

/** What an edit screen shows when its record is gone, or could not be read. */
export function RecordUnavailable({ missingTitle, missingMessage, error, onBack }: Props) {
  return (
    <View style={styles.screen}>
      {error ? (
        <EmptyState icon="alert-circle-outline" title="Impossible d'afficher cet élément" message={errorMessage(error)} />
      ) : (
        <EmptyState icon="file-remove-outline" title={missingTitle} message={missingMessage} />
      )}
      <View style={styles.actions}>
        <BigButton label="Retour" onPress={onBack} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  actions: { padding: spacing.md },
});
