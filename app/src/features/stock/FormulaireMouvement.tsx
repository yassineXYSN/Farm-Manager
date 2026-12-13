import { useRef, useState } from 'react';
import type { TextInput } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { confirmDestructive } from '../../components/confirm';
import { DateField } from '../../components/DateField';
import { ErrorText } from '../../components/ErrorText';
import { FormScroll } from '../../components/FormScroll';
import { Choix, Enregistre, FieldGroup, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { TextField } from '../../components/TextField';
import { TextPromptModal } from '../../components/TextPromptModal';
import type { Mouvement, SiteStock, StockProduit } from '../../db/stock';
import { colors } from '../../theme';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { formatQuantite } from '../../utils/quantite';
import { useFermeture } from '../rapide/useFermeture';
import { useSetDerniersChoix } from '../rapide/queries';
import { ChampProduit } from './ChampProduit';
import { emptyMouvementForm, toMouvementInput, type MouvementFormErrors, type MouvementFormState } from './mouvementForm';
import { useCreerSite, useDeleteMouvement, useSaveMouvement } from './queries';

const SENS = [
  { cle: 'entree' as const, libelle: 'Entrée', couleur: colors.success, icone: 'arrow-down-bold' as const },
  { cle: 'sortie' as const, libelle: 'Sortie', couleur: colors.danger, icone: 'arrow-up-bold' as const },
];

const NOUVEAU_SITE = -1;

export interface MouvementEnCours {
  produitId: number | null;
  mouvement: MouvementFormState;
}

interface Props {
  produits: StockProduit[];
  recents: number[];
  sites: SiteStock[];
  initial: MouvementEnCours;
  /** The movement being edited; null = a new one. */
  original: Mouvement | null;
  /** Opened by the home-screen widget: closes back to the home screen once saved. */
  depuisWidget: boolean;
}

/**
 * An entrée or a sortie of a product at a site: the Stock screen's form and
 * the widget's "+ Stock" alike. The product is found by typing a few letters.
 */
export function FormulaireMouvement({ produits, recents, sites, initial, original, depuisWidget }: Props) {
  const [form, setForm] = useState(initial);
  const [depart, setDepart] = useState(initial);
  // Bumped by "en ajouter un autre": the product field starts empty again.
  const [tour, setTour] = useState(0);
  const [erreurs, setErreurs] = useState<MouvementFormErrors & { produit?: string }>({});
  const [erreur, setErreur] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const [nouveauSite, setNouveauSite] = useState(false);
  const [erreurSite, setErreurSite] = useState<string>();
  const quantite = useRef<TextInput>(null);
  // Set synchronously on the first tap: a quick double tap must not save twice.
  const envoi = useRef(false);

  const enregistrer = useSaveMouvement();
  const supprimer = useDeleteMouvement();
  const creerSite = useCreerSite();
  const retenir = useSetDerniersChoix();
  const aplatir = (etat: MouvementEnCours) => ({ ...etat.mouvement, produitId: etat.produitId });
  const fermer = useFermeture(depuisWidget, hasUnsavedChanges(aplatir(depart), aplatir(form)));
  const occupe = enregistrer.isPending || supprimer.isPending;

  const produit = produits.find((p) => p.id === form.produitId);
  const changer = (changes: Partial<MouvementFormState>) => setForm((actuel) => ({ ...actuel, mouvement: { ...actuel.mouvement, ...changes } }));

  const valider = async (unAutre: boolean) => {
    if (envoi.current) {
      return;
    }
    const resultat = form.produitId === null ? null : toMouvementInput(form.mouvement, form.produitId);
    if (resultat === null || !resultat.ok) {
      setErreurs({ produit: resultat === null ? 'Choisissez le produit.' : undefined, ...(resultat?.ok === false ? resultat.errors : {}) });
      if (resultat !== null) {
        quantite.current?.focus();
      }
      return;
    }
    envoi.current = true;
    setErreurs({});
    setErreur(undefined);
    try {
      await enregistrer.mutateAsync({ id: original?.id, input: resultat.input });
      if (!original) {
        await retenir.mutateAsync({ siteStockId: resultat.input.siteId }).catch(() => undefined);
      }
      const site = sites.find((s) => s.id === resultat.input.siteId)?.nom ?? '';
      const texte = `${resultat.input.sens === 'entree' ? 'Entrée' : 'Sortie'} de ${formatQuantite(resultat.input.quantiteMilli, produit?.unite)} de « ${produit?.nom} » enregistrée à ${site}.`;
      if (unAutre) {
        const suivant = { produitId: null, mouvement: emptyMouvementForm(form.mouvement.sens, resultat.input.siteId, form.mouvement.date) };
        setForm(suivant);
        setDepart(suivant);
        setTour((n) => n + 1);
        setMessage(texte);
      } else {
        fermer(texte);
      }
    } catch (e) {
      setErreur(errorMessage(e));
    } finally {
      envoi.current = false;
    }
  };

  const onSupprimer = async () => {
    if (!original || envoi.current) {
      return;
    }
    const confirme = await confirmDestructive({
      title: 'Supprimer le mouvement',
      message: 'Supprimer ce mouvement ? Le stock sera recalculé.',
      confirmLabel: 'Supprimer',
    });
    if (!confirme) {
      return;
    }
    envoi.current = true;
    try {
      await supprimer.mutateAsync(original.id);
      fermer();
    } catch (e) {
      setErreur(errorMessage(e));
    } finally {
      envoi.current = false;
    }
  };

  const optionsSites = [
    ...sites.map((site) => ({ cle: site.id, libelle: site.nom, icone: 'map-marker-outline' as const })),
    // His sites from before may not be in the list any more: the edited movement keeps showing its own.
    ...(original && !sites.some((s) => s.id === original.siteId) ? [{ cle: original.siteId, libelle: original.siteNom }] : []),
    { cle: NOUVEAU_SITE, libelle: 'Nouveau site…', icone: 'plus' as const },
  ];

  return (
    <KeyboardAwareScreen>
      <FormScroll>
        <Enregistre message={message} />
        <Choix options={SENS} valeur={form.mouvement.sens} onChoix={(sens) => changer({ sens })} />

        <ChampProduit
          key={tour}
          produits={produits}
          recents={recents}
          produitId={form.produitId}
          onChoix={(produitId) => {
            setForm((actuel) => ({ ...actuel, produitId }));
            if (produitId !== null) {
              setErreurs((actuelles) => ({ ...actuelles, produit: undefined }));
            }
          }}
          erreur={erreurs.produit}
          autoFocus={!original && form.produitId === null}
          onNext={() => quantite.current?.focus()}
        />

        <TextField
          ref={quantite}
          label="Quantité"
          value={form.mouvement.quantite}
          onChangeText={(valeur) => changer({ quantite: valeur })}
          keyboardType="decimal-pad"
          suffix={produit?.unite || undefined}
          amount
          placeholder="Ex. : 12 ou 2,5"
          error={erreurs.quantite}
          autoFocus={!original && form.produitId !== null}
        />

        <FieldGroup label="Site">
          <Choix
            options={optionsSites}
            valeur={form.mouvement.siteId}
            onChoix={(id) => {
              if (id === NOUVEAU_SITE) {
                setErreurSite(undefined);
                setNouveauSite(true);
              } else {
                changer({ siteId: id });
              }
            }}
          />
          {erreurs.site ? <ErrorText message={erreurs.site} /> : null}
        </FieldGroup>

        <DateField label="Date" value={form.mouvement.date} onChange={(date) => changer({ date })} />

        <TextField
          label="Note (facultatif)"
          value={form.mouvement.note}
          onChangeText={(note) => changer({ note })}
          placeholder="Ex. : livraison, traitement vigne"
          multiline
        />

        {original ? (
          <BigButton compact icon="delete-outline" variant="danger" label="Supprimer le mouvement" onPress={onSupprimer} disabled={occupe} />
        ) : null}
      </FormScroll>

      <PiedFormulaire
        onEnregistrer={() => valider(false)}
        onAutre={original ? undefined : () => valider(true)}
        autreLabel="Enregistrer et en ajouter un autre"
        occupe={occupe}
        erreur={erreur}
      />

      <TextPromptModal
        visible={nouveauSite}
        title="Nouveau site"
        label="Nom du site"
        confirmLabel="Ajouter"
        error={erreurSite}
        busy={creerSite.isPending}
        onConfirm={async (nom) => {
          try {
            changer({ siteId: await creerSite.mutateAsync(nom) });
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
