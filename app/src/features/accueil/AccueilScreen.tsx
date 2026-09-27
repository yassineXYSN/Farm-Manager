import { useNavigation } from '@react-navigation/native';

import { BigButton } from '../../components/BigButton';
import { PlaceholderScreen } from '../../components/PlaceholderScreen';

export function AccueilScreen() {
  const navigation = useNavigation();
  return (
    <PlaceholderScreen
      icon="barn"
      title="Gestion Ferme"
      description="Le solde de chaque caisse, ce qu'on nous doit et ce que nous devons s'afficheront ici."
    >
      <BigButton icon="chart-bar" label="Statistiques" onPress={() => navigation.navigate('Statistiques')} />
      <BigButton icon="cog-outline" label="Paramètres" onPress={() => navigation.navigate('Parametres')} />
    </PlaceholderScreen>
  );
}
