import { Alert } from 'react-native';

interface Options {
  title: string;
  message: string;
  /** The destructive button, e.g. "Supprimer". */
  confirmLabel: string;
}

/** Asks before a delete or a merge; resolves true only if the user confirmed. */
export function confirmDestructive({ title, message, confirmLabel }: Options): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Annuler', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      // Tapping outside the dialog or the back button means no.
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
