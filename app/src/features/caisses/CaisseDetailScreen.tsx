import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'CaisseDetail'>;

// Completed in the next step of Phase 2 (entries, running solde, filters).
export function CaisseDetailScreen(_props: Props) {
  return <PlaceholderScreen icon="cash-register" title="Caisse" description="Bientôt disponible." />;
}
