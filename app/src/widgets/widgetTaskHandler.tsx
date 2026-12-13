import type { WidgetTaskHandlerProps } from 'react-native-android-widget';

import { dessinerStats } from './dessinerStats';
import { WIDGETS, WidgetAjout, type NomWidget } from './WidgetAjout';

/**
 * Called by Android (headless, the app may be closed) when a widget is added,
 * resized or refreshed: it draws the widget. Taps open the app by deep link
 * (OPEN_URI), so there is no click to handle here. The five quick-add widgets
 * read nothing from the database; « Chiffres » (StatsFerme) reads it, see
 * dessinerStats.
 */
export async function widgetTaskHandler({ widgetInfo, widgetAction, renderWidget }: WidgetTaskHandlerProps): Promise<void> {
  const nom = widgetInfo.widgetName;
  if (widgetAction !== 'WIDGET_ADDED' && widgetAction !== 'WIDGET_UPDATE' && widgetAction !== 'WIDGET_RESIZED') {
    return;
  }
  if (nom === 'StatsFerme') {
    renderWidget(await dessinerStats(widgetInfo));
  } else if (nom in WIDGETS) {
    renderWidget(<WidgetAjout nom={nom as NomWidget} />);
  }
}
