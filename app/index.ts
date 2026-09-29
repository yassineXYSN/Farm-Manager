import { registerRootComponent } from 'expo';
import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';

import App from './src/App';
import { widgetTaskHandler } from './src/widgets/widgetTaskHandler';

registerRootComponent(App);
// The home-screen widgets are drawn by this headless task (Android only).
if (Platform.OS === 'android') {
  registerWidgetTaskHandler(widgetTaskHandler);
}
