import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';

import { dessinerStats } from './dessinerStats';

let minuteur: ReturnType<typeof setTimeout> | undefined;

/**
 * After the app has written something: redraw the « Chiffres » home-screen
 * widget, once, a second after the last write (a burst of saves is one
 * redraw). Does nothing off Android or when none is on the home screen, and
 * never throws: a widget that fails to refresh must not disturb a save.
 */
export function rafraichirWidgetStats(): void {
  if (Platform.OS !== 'android') {
    return;
  }
  clearTimeout(minuteur);
  minuteur = setTimeout(() => {
    requestWidgetUpdate({ widgetName: 'StatsFerme', renderWidget: dessinerStats }).catch(() => undefined);
  }, 1000);
}
