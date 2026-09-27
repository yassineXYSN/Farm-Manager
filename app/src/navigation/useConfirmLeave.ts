import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';

/**
 * Asks before leaving a form whose changes are not saved — back button,
 * header arrow or back gesture. Call the returned `allowLeave()` right before
 * navigating away on purpose (after a save or a delete).
 */
export function useConfirmLeave(dirty: boolean): () => void {
  const navigation = useNavigation();
  const allowed = useRef(false);

  useEffect(
    () =>
      navigation.addListener('beforeRemove', (event) => {
        if (!dirty || allowed.current) {
          return;
        }
        event.preventDefault();
        Alert.alert(
          'Quitter sans enregistrer ?',
          'Les informations saisies seront perdues.',
          [
            { text: 'Rester', style: 'cancel' },
            { text: 'Quitter', style: 'destructive', onPress: () => navigation.dispatch(event.data.action) },
          ],
          { cancelable: true },
        );
      }),
    [navigation, dirty],
  );

  return useCallback(() => {
    allowed.current = true;
  }, []);
}
