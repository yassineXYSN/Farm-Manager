import { createNavigationContainerRef } from '@react-navigation/native';

import type { RootStackParamList } from './types';

/** Lets code outside the screens navigate, e.g. a tapped reminder opening its credit. */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();
