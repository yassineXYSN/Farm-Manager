import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { Text, type TextInput } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { DateField } from '../../components/DateField';
import { field } from '../../components/fieldStyles';
import { FormScroll } from '../../components/FormScroll';
import { Choix, Enregistre, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { TextField } from '../../components/TextField';
import type { SourceAppro } from '../../db/approvisionnement';
import type { RootStackParamList } from '../../navigation/types';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { ACHAT_A_CREDIT, emptyApproForm, nextApproAfterSave, SOURCES, toApproInput, type ApproFormErrors, type ApproFormState } from '../approvisionnement/approForm';
import { useFournisseurs, useProduits, useSaveApprovisionnement } from '../approvisionnement/queries';
import { useDerniersChoix, useSetDerniersChoix } from './queries';
import { useFermeture } from './useFermeture';

type Props = NativeStackScreenProps<RootStackParamList, 'AjoutAchat'>;

/** Widget "+ Achat": an approvisionnement, always à crédit from its supplier (R27), in a few taps. */
export function AjoutAchatScreen({ route }: Props) {
  const derniers = useDerniersChoix();
  if (derniers.isPending) {
    return <Loading />;
  }
  return <FormulaireAchat sourceInitiale={derniers.data?.sourceAchat ?? 'interne'} depuisWidget={route.params?.depuis === 'widget'} />;
}

function FormulaireAchat({ sourceInitiale, depuisWidget }: { sourceInitiale: SourceAppro; depuisWidget: boolean }) {
  const [form, setForm] = useState(emptyApproForm(sourceInitiale, todayIso()));
  const [depart, setDepart] = useState(form);
  const [erreurs, setErreurs] = useState<ApproFormErrors>({});
  const [erreur, setErreur] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const valeur = useRef<TextInput>(null);
  const produit = useRef<TextInput>(null);
  const fournisseur = useRef<TextInput>(null);
  const envoi = useRef(false);
  const produits = useProduits();
  const fournisseurs = useFournisseurs();
  const enregistrer = useSaveApprovisionnement();
  const retenir = useSetDerniersChoix();
  const fermer = useFermeture(depuisWidget, hasUnsavedChanges(depart, form));
  const changer = (changes: Partial<ApproFormState>) => setForm((actuel) => ({ ...actuel, ...changes }));

  const valider = async (unAutre: boolean) => {
    if (envoi.current) {
      return;
    }
    const resultat = toApproInput(form);
    if (!resultat.ok) {
      setErreurs(resultat.errors);
      return;
    }
    envoi.current = true;
    setErreurs({});
    setErreur(undefined);
    try {
      await enregistrer.mutateAsync({ input: resultat.input, previousPhotoUri: null });
      await retenir.mutateAsync({ sourceAchat: form.source }).catch(() => undefined);
      const texte = `Achat de ${formatDinars(resultat.input.valeurMillimes)} enregistré (${resultat.input.produit}) : vous le devez à ${resultat.input.fournisseurNom}.`;
      if (unAutre) {
        const suivant = nextApproAfterSave(form);
        setForm(suivant);
        setDepart(suivant);
        setMessage(texte);
        valeur.current?.focus();
      } else {
        fermer(texte);
      }
    } catch (e) {
      setErreur(errorMessage(e));
    } finally {
      envoi.current = false;
    }
  };

  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <Enregistre message={message} />
        <Choix options={SOURCES.map((source) => ({ cle: source.value, libelle: source.label }))} valeur={form.source} onChoix={(source) => changer({ source })} />
        <Text style={field.aide}>{ACHAT_A_CREDIT}</Text>
        <TextField
          ref={valeur}
          label="Valeur"
          value={form.valeur}
          onChangeText={(v) => changer({ valeur: v })}
          keyboardType="decimal-pad"
          suffix="DT"
          placeholder="0"
          error={erreurs.valeur}
          autoFocus
          selectTextOnFocus
          returnKeyType="next"
          onSubmitEditing={() => produit.current?.focus()}
        />
        <AutoCompleteField
          ref={produit}
          label="Produit"
          value={form.produit}
          onChangeText={(p) => changer({ produit: p })}
          options={produits.data ?? []}
          error={erreurs.produit}
          placeholder="Ex. : mazout, engrais, semences"
          onNext={() => fournisseur.current?.focus()}
        />
        <AutoCompleteField
          ref={fournisseur}
          label="Fournisseur"
          value={form.fournisseurNom}
          onChangeText={(fournisseurNom) => changer({ fournisseurNom })}
          options={fournisseurs.data ?? []}
          creatable
          error={erreurs.fournisseurNom}
          placeholder="Qui a livré, à qui vous le devez"
          autoCapitalize="words"
        />
        <TextField
          label="N° bon de livraison (facultatif)"
          value={form.numBonLivraison}
          onChangeText={(numBonLivraison) => changer({ numBonLivraison })}
          placeholder="Ex. : 4471"
          autoCapitalize="none"
        />
        <DateField label="Date" value={form.date} onChange={(date) => changer({ date })} maximumDate={todayIso()} />
      </FormScroll>
      <PiedFormulaire
        onEnregistrer={() => valider(false)}
        onAutre={() => valider(true)}
        autreLabel="Enregistrer et en ajouter un autre"
        occupe={enregistrer.isPending}
        erreur={erreur}
      />
    </KeyboardAwareScreen>
  );
}
