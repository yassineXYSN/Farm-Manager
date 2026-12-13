import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { FormScroll } from '../../components/FormScroll';
import { Choix, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import { field } from '../../components/fieldStyles';
import type { StockProduit } from '../../db/stock';
import { plural } from '../../db/validate';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { UNITES } from './ChampProduit';
import { useDeleteProduit, useSaveProduit, useStockProduit } from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'ProduitForm'>;

export function ProduitFormScreen({ navigation, route }: Props) {
  const { produitId } = route.params;
  const produit = useStockProduit(produitId);
  // Once loaded, keep the product even if it is deleted: the screen is leaving
  // anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<StockProduit | null>(null);
  if (produit.data) {
    loaded.current = produit.data;
  }

  if (produitId !== undefined && produit.isPending) {
    return <Loading />;
  }
  if (produitId !== undefined && !loaded.current) {
    return (
      <RecordUnavailable
        missingTitle="Ce produit n'existe plus"
        missingMessage="Il a été supprimé."
        error={produit.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  return <ProduitForm produit={loaded.current} navigation={navigation} />;
}

function ProduitForm({ produit, navigation }: { produit: StockProduit | null; navigation: Props['navigation'] }) {
  const [nom, setNom] = useState(produit?.nom ?? '');
  const [unite, setUnite] = useState(produit?.unite ?? '');
  const allowLeave = useConfirmLeave(hasUnsavedChanges({ nom: produit?.nom ?? '', unite: produit?.unite ?? '' }, { nom, unite }));
  const [error, setError] = useState<string>();
  const save = useSaveProduit();
  const remove = useDeleteProduit();
  const busy = save.isPending || remove.isPending;

  const onSave = async () => {
    setError(undefined);
    try {
      const id = await save.mutateAsync({ id: produit?.id, input: { nom, unite } });
      allowLeave();
      if (produit) {
        navigation.goBack();
      } else {
        navigation.replace('ProduitDetail', { produitId: id });
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onDelete = async () => {
    if (!produit) {
      return;
    }
    const confirmed = await confirmDestructive({
      title: 'Supprimer le produit',
      message:
        produit.nbMouvements === 0
          ? `Supprimer « ${produit.nom} » ?`
          : `Supprimer « ${produit.nom} » et ses ${plural(produit.nbMouvements, 'mouvement')} ? Cette action est définitive.`,
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    try {
      await remove.mutateAsync(produit.id);
      allowLeave();
      navigation.navigate('Stock');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <TextField label="Nom du produit" value={nom} onChangeText={setNom} placeholder="Ex. : Soufre, Nitrate de calcium" autoFocus={!produit} />
        <View style={field.group}>
          <TextField label="Unité" value={unite} onChangeText={setUnite} placeholder="Ex. : kg, l" autoCapitalize="none" />
          <Choix options={UNITES.map((u) => ({ cle: u, libelle: u }))} valeur={unite} onChoix={setUnite} />
          <Text style={field.aide}>Les quantités de ce produit seront comptées dans cette unité.</Text>
        </View>
        {produit ? <BigButton compact icon="delete-outline" variant="danger" label="Supprimer le produit" onPress={onDelete} disabled={busy} /> : null}
      </FormScroll>
      <PiedFormulaire onEnregistrer={onSave} occupe={busy} erreur={error} />
    </KeyboardAwareScreen>
  );
}
