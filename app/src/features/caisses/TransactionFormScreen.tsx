import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'TransactionForm'>;

// Completed in the next step of Phase 2 (the entry form).
export function TransactionFormScreen(_props: Props) {
  return <PlaceholderScreen icon="cash-plus" title="Opération" description="Bientôt disponible." />;
}
