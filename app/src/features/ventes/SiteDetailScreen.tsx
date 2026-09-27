import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SiteDetail'>;

// Completed in the next step of Phase 3 (sales with running total).
export function SiteDetailScreen(_props: Props) {
  return <PlaceholderScreen icon="fruit-grapes-outline" title="Site" description="Bientôt disponible." />;
}
