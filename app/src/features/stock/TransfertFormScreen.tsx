import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { Text, type TextInput } from 'react-native';

import { DateField } from '../../components/DateField';
import { ErrorText } from '../../components/ErrorText';
import { field } from '../../components/fieldStyles';
import { FormScroll } from '../../components/FormScroll';
import { Choix, FieldGroup, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { TextField } from '../../components/TextField';
import { TextPromptModal } from '../../components/TextPromptModal';
import type { StockProduit } from '../../db/stock';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { formatQuantite } from '../../utils/quantite';
import { ChampProduit } from './ChampProduit';
import { useCreerSite, useProduitsRecents, useSitesStock, useStock, useTransferer } from './queries';
import { emptyTransfertForm, toTransfertInput, type TransfertFormErrors, type TransfertFormState } from './transfertForm';

type Props = NativeStackScreenProps<RootStackParamList, 'TransfertForm'>;

const NOUVEAU_SITE = -1;

/** Stock → move some of a product from one site to another: a sortie here, an entrée there, in one go. */
export function TransfertFormScreen({ navigation, route }: Props) {
  const stock = useStock();
  const sites = useSitesStock();
  const recents = useProduitsRecents();
  if (stock.isPending || sites.isPending || recents.isPending) {
    return <Loading />;
  }
  const initial = emptyTransfertForm(route.params?.produitId ?? null, route.params?.siteId ?? null, todayIso());
  return (
    <TransfertForm initial={initial} produits={stock.data ?? []} recents={recents.data ?? []} sites={sites.data ?? []} navigation={navigation} />
  );
}

interface FormProps {
  initial: TransfertFormState;
  produits: StockProduit[];
  recents: number[];
  sites: { id: number; nom: string }[];
  navigation: Props['navigation'];
}

function TransfertForm({ initial, produits, recents, sites, navigation }: FormProps) {
  const [baseline] = useState(initial);
  const [form, setForm] = useState(baseline);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(baseline, form));
  const [errors, setErrors] = useState<TransfertFormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [nouveauSite, setNouveauSite] = useState(false);
  const [erreurSite, setErreurSite] = useState<string>();
  const quantite = useRef<TextInput>(null);
  // Set synchronously on the first tap: a quick double tap must not transfer twice.
  const submitting = useRef(false);
  const transferer = useTransferer();
  const creerSite = useCreerSite();

  const update = (changes: Partial<TransfertFormState>) => setForm((current) => ({ ...current, ...changes }));
  const produit = produits.find((p) => p.id === form.produitId);
  const unite = produit?.unite ?? '';
  // Only the sites that hold some of the product can send it.
  const detenteurs = (produit?.parSite ?? []).filter((site) => site.milli > 0);
  const reste = detenteurs.find((site) => site.siteId === form.siteSourceId)?.milli ?? 0;

  const choisirProduit = (id: number | null) => {
    if (id === form.produitId) {
      return;
    }
    const seuls = (produits.find((p) => p.id === id)?.parSite ?? []).filter((site) => site.milli > 0);
    // One holder: no need to ask where it leaves from.
    update({ produitId: id, siteSourceId: seuls.length === 1 ? seuls[0].siteId : null, siteDestId: null, quantite: '' });
  };

  const onSave = async () => {
    if (submitting.current) {
      return;
    }
    const result = toTransfertInput(form, reste, formatQuantite(reste, unite));
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    submitting.current = true;
    setErrors({});
    setSaveError(undefined);
    try {
      await transferer.mutateAsync(result.input);
      allowLeave();
      navigation.goBack();
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <ChampProduit
          produits={produits}
          recents={recents}
          produitId={form.produitId}
          onChoix={choisirProduit}
          erreur={errors.produit}
          autoFocus={form.produitId === null}
          onNext={() => quantite.current?.focus()}
          creer={false}
        />

        <FieldGroup label="De (site de départ)">
          {produit ? (
            detenteurs.length > 0 ? (
              <Choix
                options={detenteurs.map((site) => ({ cle: site.siteId, libelle: `${site.siteNom} · ${formatQuantite(site.milli, unite)}` }))}
                valeur={form.siteSourceId}
                onChoix={(id) => update({ siteSourceId: id, siteDestId: form.siteDestId === id ? null : form.siteDestId })}
              />
            ) : (
              <Text style={field.aide}>Ce produit n'est en stock sur aucun site.</Text>
            )
          ) : (
            <Text style={field.aide}>Choisissez d'abord le produit.</Text>
          )}
          {errors.source ? <ErrorText message={errors.source} /> : null}
        </FieldGroup>

        <FieldGroup label="Vers (site d'arrivée)">
          <Choix
            options={[
              ...sites.filter((site) => site.id !== form.siteSourceId).map((site) => ({ cle: site.id, libelle: site.nom })),
              { cle: NOUVEAU_SITE, libelle: 'Nouveau site…', icone: 'plus' as const },
            ]}
            valeur={form.siteDestId}
            onChoix={(id) => {
              if (id === NOUVEAU_SITE) {
                setErreurSite(undefined);
                setNouveauSite(true);
              } else {
                update({ siteDestId: id });
              }
            }}
          />
          {errors.dest ? <ErrorText message={errors.dest} /> : null}
        </FieldGroup>

        <TextField
          ref={quantite}
          label="Quantité"
          value={form.quantite}
          onChangeText={(valeur) => update({ quantite: valeur })}
          keyboardType="decimal-pad"
          suffix={unite || undefined}
          amount
          placeholder="Ex. : 12 ou 2,5"
          error={errors.quantite}
        />
        <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />
        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} placeholder="Ex. : pour le traitement de la vigne" multiline />
      </FormScroll>

      <PiedFormulaire label="Transférer" icon="swap-horizontal" onEnregistrer={onSave} occupe={transferer.isPending} erreur={saveError} />

      <TextPromptModal
        visible={nouveauSite}
        title="Nouveau site"
        label="Nom du site"
        confirmLabel="Ajouter"
        error={erreurSite}
        busy={creerSite.isPending}
        onConfirm={async (nom) => {
          try {
            update({ siteDestId: await creerSite.mutateAsync(nom) });
            setNouveauSite(false);
          } catch (e) {
            setErreurSite(errorMessage(e));
          }
        }}
        onClose={() => setNouveauSite(false)}
      />
    </KeyboardAwareScreen>
  );
}
