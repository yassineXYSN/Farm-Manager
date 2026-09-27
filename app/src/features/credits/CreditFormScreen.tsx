import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'CreditForm'>;

// Completed by the Phase 5 screen tasks.
export function CreditFormScreen(_props: Props) {
  return <PlaceholderScreen icon="handshake-outline" title="Crédit" description="Bientôt disponible." />;
}
