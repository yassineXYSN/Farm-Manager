import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, type TextInput } from 'react-native';

import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import type { SourceAppro } from '../../db/approvisionnement';
import type { DerniersChoix } from '../../db/rapide';
import type { RootStackParamList } from '../../navigation/types';
import { spacing } from '../../theme';
import { formatDinars } from '../../utils/currency';
import { todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { suggestions } from '../../utils/suggestions';
import { SOURCES } from '../approvisionnement/approForm';
import { CaisseAchatField } from '../approvisionnement/CaisseAchatField';
import { useFournisseurs, useProduits, useSaveApprovisionnement } from '../approvisionnement/queries';
import { useCaisses } from '../caisses/queries';
import { MODES } from './AjoutVenteScreen';
import { ChampRapide, DateRapide, Enregistre, GrosChoix, MontantGeant, PiedRapide, Section, Suggestions } from './composants';
import { useDerniersChoix, useSetDerniersChoix } from './queries';
import { toAchatRapide, type AchatRapide, type AchatRapideErrors } from './rapideForm';
import { useFermeture } from './useFermeture';

type Props = NativeStackScreenProps<RootStackParamList, 'AjoutAchat'>;

/** Widget "+ Achat": an approvisionnement, de notre société paid from a caisse, in a few taps. */
export function AjoutAchatScreen({ route }: Props) {
  const derniers = useDerniersChoix();
  const caisses = useCaisses();
  if (derniers.isPending || caisses.isPending) {
    return <Loading />;
  }
  const ids = new Set((caisses.data ?? []).map((caisse) => caisse.id));
  const choix: DerniersChoix = derniers.data ?? { caisseId: null, siteId: null, sourceAchat: null, caisseAchatId: null };
  // The caisse of the last purchase de notre société, else the last one used, if it still exists.
  const caisse = [choix.caisseAchatId, choix.caisseId].find((id): id is number => id !== null && ids.has(id)) ?? null;
  return <FormulaireAchat sourceInitiale={choix.sourceAchat ?? 'interne'} caisseInitiale={caisse} depuisWidget={route.params?.depuis === 'widget'} />;
}

function FormulaireAchat({
  sourceInitiale,
  caisseInitiale,
  depuisWidget,
}: {
  sourceInitiale: SourceAppro;
  caisseInitiale: number | null;
  depuisWidget: boolean;
}) {
  const vide = (source: SourceAppro, caisseId: number | null, date = todayIso()): AchatRapide => ({
    source,
    produit: '',
    valeur: '',
    mode: 'comptant',
    paye: '',
    fournisseurNom: '',
    numBonLivraison: '',
    caisseId,
    rubriqueId: null,
    date,
  });
  const [form, setForm] = useState(vide(sourceInitiale, caisseInitiale));
  const [depart, setDepart] = useState(form);
  const [erreurs, setErreurs] = useState<AchatRapideErrors>({});
  const [erreur, setErreur] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const valeur = useRef<TextInput>(null);
  const envoi = useRef(false);
  const produits = useProduits();
  const fournisseurs = useFournisseurs();
  const enregistrer = useSaveApprovisionnement();
  const retenir = useSetDerniersChoix();
  const fermer = useFermeture(depuisWidget, hasUnsavedChanges(depart, form));
  const changer = (changes: Partial<AchatRapide>) => setForm((actuel) => ({ ...actuel, ...changes }));

  const valider = async (unAutre: boolean) => {
    if (envoi.current) {
      return;
    }
    const resultat = toAchatRapide(form);
    if (!resultat.ok) {
      setErreurs(resultat.errors);
      return;
    }
    envoi.current = true;
    setErreurs({});
    setErreur(undefined);
    try {
      await enregistrer.mutateAsync({ input: resultat.input, previousPhotoUri: null });
      await retenir
        .mutateAsync({ sourceAchat: form.source, ...(form.source === 'interne' ? { caisseAchatId: form.caisseId } : {}) })
        .catch(() => undefined);
      const credit = resultat.input.montantCreditMillimes ?? 0;
      const texte =
        `Achat de ${formatDinars(resultat.input.valeurMillimes)} enregistré (${resultat.input.produit})` +
        (credit > 0 ? ` — reste à payer ${formatDinars(credit)}.` : '.');
      if (unAutre) {
        const suivant = { ...vide(form.source, form.caisseId, form.date), mode: form.mode };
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

  const credit = form.mode === 'credit';
  return (
    <KeyboardAwareScreen>
      <ScrollView contentContainerStyle={styles.contenu} keyboardShouldPersistTaps="handled">
        <Enregistre message={message} />
        <GrosChoix
          options={SOURCES.map((source) => ({ cle: source.value, libelle: source.label }))}
          valeur={form.source}
          onChoix={(source) => changer({ source })}
        />
        <MontantGeant ref={valeur} libelle="Valeur" valeur={form.valeur} onChange={(v) => changer({ valeur: v })} erreur={erreurs.valeur} autoFocus />
        <Section titre="Produit">
          <ChampRapide
            libelle="Produit"
            valeur={form.produit}
            onChange={(produit) => changer({ produit })}
            erreur={erreurs.produit}
            placeholder="Ex. : mazout, engrais, semences"
          />
          <Suggestions
            items={form.produit ? suggestions(produits.data ?? [], form.produit, 6) : (produits.data ?? []).slice(0, 6)}
            onChoix={(produit) => changer({ produit })}
          />
        </Section>
        {form.source === 'interne' ? (
          <CaisseAchatField
            caisseId={form.caisseId}
            rubriqueId={form.rubriqueId}
            produit={form.produit}
            onChange={(changes) => changer(changes)}
            grand
          />
        ) : null}
        <GrosChoix options={MODES} valeur={form.mode} onChoix={(mode) => changer({ mode })} />
        <Section titre={credit ? 'Fournisseur' : 'Fournisseur (facultatif)'}>
          <ChampRapide
            libelle="Fournisseur"
            valeur={form.fournisseurNom}
            onChange={(fournisseurNom) => changer({ fournisseurNom })}
            erreur={erreurs.fournisseurNom}
            placeholder="Qui a livré"
            majuscules="words"
          />
          <Suggestions
            items={suggestions(fournisseurs.data ?? [], form.fournisseurNom, 6)}
            onChoix={(fournisseurNom) => changer({ fournisseurNom })}
          />
        </Section>
        {credit ? (
          <Section titre="Payé aujourd'hui (facultatif)">
            <ChampRapide
              libelle="Payé aujourd'hui"
              valeur={form.paye}
              onChange={(paye) => changer({ paye })}
              erreur={erreurs.paye}
              placeholder="Vide = rien payé, tout à crédit"
              clavier="decimal-pad"
            />
          </Section>
        ) : null}
        <Section titre="N° bon de livraison (facultatif)">
          <ChampRapide
            libelle="N° bon de livraison"
            valeur={form.numBonLivraison}
            onChange={(numBonLivraison) => changer({ numBonLivraison })}
            placeholder="Ex. : 4471"
            majuscules="none"
          />
        </Section>
        <DateRapide valeur={form.date} onChange={(date) => changer({ date })} />
      </ScrollView>
      <PiedRapide onEnregistrer={() => valider(false)} onAutre={() => valider(true)} occupe={enregistrer.isPending} erreur={erreur} />
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  contenu: { padding: spacing.md, gap: spacing.lg, paddingBottom: spacing.xl },
});
