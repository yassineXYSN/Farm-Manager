import { useRef, useState, type RefObject } from 'react';
import { Text, type TextInput } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { DateField } from '../../components/DateField';
import { field } from '../../components/fieldStyles';
import { Choix } from '../../components/formulaire';
import { PickerField } from '../../components/PickerField';
import { TextField } from '../../components/TextField';
import { accepteEntrees, type CaisseResume } from '../../db/caisses';
import { trouverRubrique, type Rubrique } from '../../db/rubriques';
import { normalizeLabel } from '../../db/seed/rubriques';
import { colors } from '../../theme';
import { useSuggestionsCaisse } from '../rapide/queries';
import { useCreateRubrique } from './queries';
import { RubriquePicker } from './RubriquePicker';
import { rubriquesPour, type TransactionFormState, type TypeOperation } from './transactionForm';

const TYPES = [
  { cle: 'depense' as const, libelle: 'Dépense', couleur: colors.danger, icone: 'arrow-up-bold' as const },
  { cle: 'entree' as const, libelle: 'Entrée', couleur: colors.success, icone: 'arrow-down-bold' as const },
];

/** Whether the Entrée / Dépense choice is offered in this caisse (R28): the global caisse, or no global caisse yet. */
export function entreesPermises(caisseId: number, caisses: CaisseResume[]): boolean {
  const caisse = caisses.find((c) => c.id === caisseId);
  return caisse ? accepteEntrees(caisse) : true;
}

type Champs = Pick<TransactionFormState, 'type' | 'montant' | 'designation' | 'rubriqueId' | 'date'>;

interface Props {
  caisseId: number;
  caisses: CaisseResume[];
  valeurs: Champs;
  onChange: (changes: Partial<Champs>) => void;
  /** Every rubrique of the caisse, both sides. */
  rubriques: Rubrique[];
  /** The rubrique's name when it is no longer in the list (an entry being edited). */
  rubriqueNom?: string | null;
  erreurMontant?: string;
  montantRef: RefObject<TextInput | null>;
  autoFocus: boolean;
  /** An entrée saved before R28 in a caisse that no longer takes them: its side can still be seen and changed. */
  entreeExistante?: boolean;
  /** After the désignation: the keyboard's "next", or a suggestion tapped. */
  apresDesignation?: () => void;
  onGererRubriques: () => void;
}

/**
 * The fields of a caisse opération, shared by the caisse's form and the
 * widget's "+ Caisse": side, amount, désignation (suggested from what he
 * typed before in this caisse, with the rubrique it had), rubrique, day.
 * Only the global caisse takes entrées: elsewhere it is a dépense, no choice.
 */
export function ChampsOperation({
  caisseId,
  caisses,
  valeurs,
  onChange,
  rubriques,
  rubriqueNom,
  erreurMontant,
  montantRef,
  autoFocus,
  entreeExistante,
  apresDesignation,
  onGererRubriques,
}: Props) {
  const [choixRubrique, setChoixRubrique] = useState(false);
  const designationRef = useRef<TextInput>(null);
  // The rubrique filled in from the désignation, not chosen by him: it may still follow what he types.
  const devinee = useRef<number | null>(null);
  const suggestions = useSuggestionsCaisse(caisseId, valeurs.type);
  const creerRubrique = useCreateRubrique();

  const entrees = entreesPermises(caisseId, caisses);
  const sansGlobale = !caisses.some((caisse) => caisse.globale);
  const duCote = rubriquesPour(rubriques, valeurs.type);
  const choisie = rubriques.find((rubrique) => rubrique.id === valeurs.rubriqueId);
  // An entry keeps showing its rubrique even if it no longer fits its side.
  const proposees = choisie && !duCote.includes(choisie) ? [choisie, ...duCote] : duCote;
  const libelleRubrique = valeurs.rubriqueId === null ? 'Aucune rubrique' : (choisie?.nom ?? rubriqueNom ?? 'Rubrique');
  const designations = suggestions.data?.designations ?? [];

  const changerDesignation = (designation: string) => {
    if (valeurs.rubriqueId !== null && valeurs.rubriqueId !== devinee.current) {
      onChange({ designation });
      return;
    }
    devinee.current = trouverRubrique(duCote, designation, { motEntier: true })?.id ?? null;
    onChange({ designation, rubriqueId: devinee.current });
  };

  const choisirDesignation = (designation: string) => {
    const cle = normalizeLabel(designation);
    const connue = designations.find((d) => normalizeLabel(d.designation) === cle);
    if (connue?.rubriqueId != null && rubriques.some((r) => r.id === connue.rubriqueId)) {
      devinee.current = connue.rubriqueId;
      onChange({ designation, rubriqueId: connue.rubriqueId });
    } else {
      changerDesignation(designation);
    }
  };

  const changerType = (type: TypeOperation) => {
    const garde = valeurs.rubriqueId === null || rubriquesPour(rubriques, type).some((r) => r.id === valeurs.rubriqueId);
    onChange({ type, rubriqueId: garde ? valeurs.rubriqueId : null });
  };

  return (
    <>
      {entrees || entreeExistante ? (
        <>
          <Choix options={TYPES} valeur={valeurs.type} onChoix={changerType} />
          {sansGlobale && valeurs.type === 'entree' ? (
            <Text style={field.aide}>Astuce : marquez votre caisse globale (Modifier la caisse) : elle seule recevra l'argent.</Text>
          ) : null}
        </>
      ) : (
        <Text style={field.aide}>Dépense seulement : seule la caisse globale reçoit de l'argent.</Text>
      )}

      <TextField
        ref={montantRef}
        label="Montant"
        value={valeurs.montant}
        onChangeText={(montant) => onChange({ montant })}
        keyboardType="decimal-pad"
        suffix="DT"
        placeholder="Ex. : 1500 ou 1500,250"
        error={erreurMontant}
        autoFocus={autoFocus}
        returnKeyType="next"
        onSubmitEditing={() => designationRef.current?.focus()}
      />

      <AutoCompleteField
        ref={designationRef}
        label="Désignation"
        value={valeurs.designation}
        onChangeText={changerDesignation}
        onPick={choisirDesignation}
        options={designations.map((d) => d.designation)}
        placeholder={valeurs.type === 'depense' ? 'Ex. : mazout tracteur, ouvriers…' : "Ex. : versement d'Amine"}
        onNext={apresDesignation}
      />

      <PickerField label="Rubrique" value={libelleRubrique} empty={valeurs.rubriqueId === null} onPress={() => setChoixRubrique(true)} />

      <DateField label="Date" value={valeurs.date} onChange={(date) => onChange({ date })} />

      <RubriquePicker
        visible={choixRubrique}
        title="Rubrique"
        mode="form"
        rubriques={proposees}
        selected={valeurs.rubriqueId}
        onSelect={(rubriqueId) => {
          onChange({ rubriqueId: rubriqueId ?? null });
          setChoixRubrique(false);
        }}
        onClose={() => setChoixRubrique(false)}
        onCreate={async (nom) => {
          const id = await creerRubrique.mutateAsync({ nom, sens: valeurs.type });
          onChange({ rubriqueId: id });
          setChoixRubrique(false);
        }}
        onManage={() => {
          setChoixRubrique(false);
          onGererRubriques();
        }}
      />
    </>
  );
}
