import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import type { TextInput } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { DateField } from '../../components/DateField';
import { EmptyState } from '../../components/EmptyState';
import { FormScroll } from '../../components/FormScroll';
import { Choix, Enregistre, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { TextField } from '../../components/TextField';
import type { SiteResume } from '../../db/ventes';
import type { RootStackParamList } from '../../navigation/types';
import { colors } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { useClients, useSaveVente, useSites } from '../ventes/queries';
import { useDerniersChoix, useSetDerniersChoix } from './queries';
import { toVenteRapide, type ModeRapide, type VenteRapide, type VenteRapideErrors } from './rapideForm';
import { useFermeture } from './useFermeture';

type Props = NativeStackScreenProps<RootStackParamList, 'AjoutVente'>;

/** Widget "+ Vente": a sale on a site, paid or on credit, in a few taps. */
export function AjoutVenteScreen({ navigation, route }: Props) {
  const sites = useSites();
  const derniers = useDerniersChoix();
  const depuisWidget = route.params?.depuis === 'widget';

  if (sites.isPending || derniers.isPending) {
    return <Loading />;
  }
  const liste = sites.data ?? [];
  if (liste.length === 0) {
    return (
      <EmptyState
        icon="basket-outline"
        title="Aucun site de vente"
        message="Créez d'abord un site de vente, par exemple un marché ou une parcelle."
        action={{ label: 'Créer un site', onPress: () => navigation.replace('SiteForm', {}) }}
      />
    );
  }
  const dernier = liste.find((site) => site.id === derniers.data?.siteId);
  return <FormulaireVente sites={liste} siteInitial={(dernier ?? liste[0]).id} depuisWidget={depuisWidget} />;
}

/** Comptant / À crédit, shared with the sale form. */
export const MODES: { cle: ModeRapide; libelle: string; couleur: string }[] = [
  { cle: 'comptant', libelle: 'Comptant', couleur: colors.primary },
  { cle: 'credit', libelle: 'À crédit', couleur: colors.danger },
];

function FormulaireVente({ sites, siteInitial, depuisWidget }: { sites: SiteResume[]; siteInitial: number; depuisWidget: boolean }) {
  const vide = (mode: ModeRapide = 'comptant', date = todayIso()): VenteRapide => ({ montant: '', mode, paye: '', clientNom: '', date });
  const [siteId, setSiteId] = useState(siteInitial);
  const [form, setForm] = useState(vide());
  const [depart, setDepart] = useState(form);
  const [erreurs, setErreurs] = useState<VenteRapideErrors>({});
  const [erreur, setErreur] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const montant = useRef<TextInput>(null);
  const paye = useRef<TextInput>(null);
  const envoi = useRef(false);
  const clients = useClients();
  const enregistrer = useSaveVente();
  const retenir = useSetDerniersChoix();
  const fermer = useFermeture(depuisWidget, hasUnsavedChanges(depart, form));
  const changer = (changes: Partial<VenteRapide>) => setForm((actuel) => ({ ...actuel, ...changes }));

  const valider = async (uneAutre: boolean) => {
    if (envoi.current) {
      return;
    }
    const resultat = toVenteRapide(siteId, form);
    if (!resultat.ok) {
      setErreurs(resultat.errors);
      return;
    }
    envoi.current = true;
    setErreurs({});
    setErreur(undefined);
    try {
      await enregistrer.mutateAsync({ siteId: resultat.siteId, input: resultat.input });
      await retenir.mutateAsync({ siteId }).catch(() => undefined);
      const site = sites.find((s) => s.id === siteId)?.nom ?? '';
      const credit = resultat.input.montantCreditMillimes ?? 0;
      const texte =
        `Vente de ${formatDinars(resultat.input.montantMillimes)} enregistrée à « ${site} »` +
        (credit > 0 ? ` — ${resultat.input.clientNom} doit ${formatDinars(credit)}.` : '.');
      if (uneAutre) {
        const suivant = vide(form.mode, form.date);
        setForm(suivant);
        setDepart(suivant);
        setMessage(texte);
        montant.current?.focus();
      } else {
        fermer(texte);
      }
    } catch (e) {
      setErreur(errorMessage(e));
    } finally {
      envoi.current = false;
    }
  };

  const credit = form.mode === 'credit';
  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <Enregistre message={message} />
        <Choix
          label="Site"
          options={sites.map((site) => ({ cle: site.id, libelle: site.nom, icone: 'basket-outline' as const }))}
          valeur={siteId}
          onChoix={setSiteId}
        />
        <TextField
          ref={montant}
          label="Montant de la vente"
          value={form.montant}
          onChangeText={(m) => changer({ montant: m })}
          keyboardType="decimal-pad"
          suffix="DT"
          placeholder="0"
          error={erreurs.montant}
          autoFocus
          selectTextOnFocus
        />
        <Choix options={MODES} valeur={form.mode} onChoix={(mode) => changer({ mode })} />
        {credit ? (
          <>
            <AutoCompleteField
              label="Client"
              value={form.clientNom}
              onChangeText={(clientNom) => changer({ clientNom })}
              options={clients.data ?? []}
              creatable
              error={erreurs.clientNom}
              placeholder="Qui doit le reste"
              autoCapitalize="words"
              onNext={() => paye.current?.focus()}
            />
            <TextField
              ref={paye}
              label="Payé aujourd'hui"
              value={form.paye}
              onChangeText={(p) => changer({ paye: p })}
              error={erreurs.paye}
              placeholder="Vide = rien payé, tout à crédit"
              keyboardType="decimal-pad"
              suffix="DT"
              amount={false}
            />
          </>
        ) : null}
        <DateField label="Date" value={form.date} onChange={(date) => changer({ date })} maximumDate={todayIso()} />
      </FormScroll>
      <PiedFormulaire onEnregistrer={() => valider(false)} onAutre={() => valider(true)} occupe={enregistrer.isPending} erreur={erreur} />
    </KeyboardAwareScreen>
  );
}
