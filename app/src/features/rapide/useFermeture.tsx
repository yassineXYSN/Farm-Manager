import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect } from 'react';
import { Alert, BackHandler, Platform, ToastAndroid } from 'react-native';

import { HeaderIconButton } from '../../components/HeaderIconButton';
import { navigationRef } from '../../navigation/navigationRef';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';

/**
 * How a quick-add screen closes. Opened from a home-screen widget, it goes
 * back to what he was doing: the screen leaves the app's stack (the app
 * reopens where it was), a short message confirms what was saved, and
 * Android puts the app behind the home screen, as the Home button does.
 * Back and the header's ✕ do the same, asking first if something was typed.
 * Opened from inside the app, it is an ordinary form screen.
 *
 * Returns `fermer(message)`, to call once the entry is saved.
 */
export function useFermeture(depuisWidget: boolean, modifie: boolean) {
  const navigation = useNavigation();
  const allowLeave = useConfirmLeave(modifie && !depuisWidget);

  const fermer = useCallback(
    (message?: string) => {
      allowLeave();
      if (navigation.canGoBack()) {
        navigation.goBack();
      } else if (navigationRef.isReady()) {
        navigationRef.reset({ index: 0, routes: [{ name: 'Onglets' }] });
      }
      if (depuisWidget && Platform.OS === 'android') {
        if (message) {
          ToastAndroid.show(message, ToastAndroid.LONG);
        }
        BackHandler.exitApp();
      }
    },
    [allowLeave, navigation, depuisWidget],
  );

  const quitter = useCallback(() => {
    if (!modifie) {
      fermer();
      return;
    }
    Alert.alert(
      'Quitter sans enregistrer ?',
      'Les informations saisies seront perdues.',
      [
        { text: 'Rester', style: 'cancel' },
        { text: 'Quitter', style: 'destructive', onPress: () => fermer() },
      ],
      { cancelable: true },
    );
  }, [modifie, fermer]);

  useEffect(() => {
    if (!depuisWidget) {
      return;
    }
    const abonnement = BackHandler.addEventListener('hardwareBackPress', () => {
      quitter();
      return true;
    });
    return () => abonnement.remove();
  }, [depuisWidget, quitter]);

  useLayoutEffect(() => {
    if (depuisWidget) {
      navigation.setOptions({
        headerBackVisible: false,
        headerLeft: () => <HeaderIconButton icon="close" label="Fermer" onPress={quitter} />,
      });
    }
  }, [navigation, depuisWidget, quitter]);

  return fermer;
}
