import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PlaceholderScreen } from '../../components/PlaceholderScreen';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'VenteForm'>;

// Completed in the next step of Phase 3 (the sale form).
export function VenteFormScreen(_props: Props) {
  return <PlaceholderScreen icon="cash-plus" title="Vente" description="Bientôt disponible." />;
}
