import type { WidgetTaskHandlerProps } from 'react-native-android-widget';

import { WIDGETS, WidgetAjout, type NomWidget } from './WidgetAjout';

/**
 * Called by Android (headless, the app may be closed) when a widget is added,
 * resized or refreshed: it draws the widget. Taps open the app by deep link
 * (OPEN_URI), so there is no click to handle here.
 */
export async function widgetTaskHandler({ widgetInfo, widgetAction, renderWidget }: WidgetTaskHandlerProps): Promise<void> {
  const nom = widgetInfo.widgetName as NomWidget;
  if (!(nom in WIDGETS)) {
    return;
  }
  if (widgetAction === 'WIDGET_ADDED' || widgetAction === 'WIDGET_UPDATE' || widgetAction === 'WIDGET_RESIZED') {
    renderWidget(<WidgetAjout nom={nom} />);
  }
}
