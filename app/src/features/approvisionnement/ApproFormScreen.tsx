import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type ScrollView, type TextInput } from 'react-native';

import { AutoCompleteField } from '../../components/AutoCompleteField';
import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { confirmDestructive } from '../../components/confirm';
import { DateField } from '../../components/DateField';
import { field } from '../../components/fieldStyles';
import { FormScroll } from '../../components/FormScroll';
import { Choix, Enregistre, PiedFormulaire } from '../../components/formulaire';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { OptionalDateField } from '../../components/OptionalDateField';
import { PhotoField } from '../../components/PhotoField';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { TextField } from '../../components/TextField';
import type { ApprovisionnementLigne } from '../../db/approvisionnement';
import { normalizeLabel } from '../../db/seed/rubriques';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors, fonts, fontSize, radii, spacing } from '../../theme';
import { formatDinars, parseDinars } from '../../utils/currency';
import { formatDateFr, todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { useCaisses } from '../caisses/queries';
import { messageSupprimerAvecCredit } from '../credits/messages';
import { appliquerScan, champsNonLus, etatChamp, valeursDuScan, type ValeursLues } from '../scan/applyScan';
import { DocumentPanel } from '../scan/DocumentPanel';
import type { ScanResultat, SourceScan } from '../scan/lecture';
import { LuSurFacture } from '../scan/LuSurFacture';
import { ScanBanner } from '../scan/ScanBanner';
import { ScanCard } from '../scan/ScanCard';
import { TexteLu } from '../scan/TexteLu';
import { useScanFacture } from '../scan/useScanFacture';
import {
  ACHAT_A_CREDIT,
  emptyApproForm,
  estAchatComptant,
  fromAppro,
  nextApproAfterSave,
  SOURCES,
  toApproInput,
  type ApproFormErrors,
  type ApproFormState,
} from './approForm';
import {
  useApprovisionnement,
  useApprovisionnements,
  useDeleteApprovisionnement,
  useFournisseurs,
  useProduits,
  useReadApprovisionnement,
  useSaveApprovisionnement,
} from './queries';

type Props = NativeStackScreenProps<RootStackParamList, 'ApproForm'>;

export function ApproFormScreen({ navigation, route }: Props) {
  const { source, approId } = route.params;
  const editing = approId !== undefined;
  const existing = useApprovisionnement(approId);
  // Once loaded, keep the purchase even if it is deleted: the screen is
  // leaving anyway, and must not flash "n'existe plus" on the way out.
  const loaded = useRef<ApprovisionnementLigne | null>(null);
  if (existing.data) {
    loaded.current = existing.data;
  }

  if (editing && existing.isPending) {
    return <Loading />;
  }
  if (editing && !loaded.current) {
    return (
      <RecordUnavailable
        missingTitle="Cet achat n'existe plus"
        missingMessage="Il a été supprimé."
        error={existing.error}
        onBack={() => navigation.goBack()}
      />
    );
  }
  const original = loaded.current;
  const initial = original ? fromAppro(original) : emptyApproForm(source, todayIso());
  // Mounted once the purchase is known, so the fields start from its values.
  return <ApproForm original={original} initial={initial} navigation={navigation} />;
}

interface FormProps {
  original: ApprovisionnementLigne | null;
  initial: ApproFormState;
  navigation: Props['navigation'];
}

const UNITES = ['L', 'kg', 'sac', 'tonne', 'unité'];

/** "2702,75" → "2 702,750 DT", as the amount reads on the invoice. */
const formatValeur = (valeur: string) => {
  const millimes = parseDinars(valeur);
  return millimes === null ? valeur : formatDinars(millimes);
};

interface ScanEnCours {
  resultat: ScanResultat;
  /** What it read, as the fields hold it: for "Lu sur la facture" and the next scan. */
  lus: ValeursLues;
  probleme?: string;
}

function ApproForm({ original, initial, navigation }: FormProps) {
  const [form, setForm] = useState(initial);
  // What the form started from, or was reset to by "ajouter un autre".
  const [baseline, setBaseline] = useState(initial);
  const allowLeave = useConfirmLeave(hasUnsavedChanges(baseline, form));
  const [errors, setErrors] = useState<ApproFormErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [message, setMessage] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const quantite = useRef<TextInput>(null);
  const valeur = useRef<TextInput>(null);
  const numBl = useRef<TextInput>(null);
  // Set synchronously on the first tap: React Query reports "pending" a tick
  // later, and a quick double tap must not save the purchase twice.
  const submitting = useRef(false);
  const save = useSaveApprovisionnement();
  const remove = useDeleteApprovisionnement();
  const readAchat = useReadApprovisionnement();
  const fournisseurs = useFournisseurs();
  const produits = useProduits();
  // Each product's unit, from its last purchase on this side.
  const achats = useApprovisionnements(form.source);
  const { lancer, enCours } = useScanFacture();
  // The scan on the form (a new purchase only): nothing of it is saved before "Enregistrer".
  const [scan, setScan] = useState<ScanEnCours | null>(null);
  const [erreurScan, setErreurScan] = useState<string>();
  const busy = save.isPending || remove.isPending || enCours !== null;
  // An achat paid cash before R27 stays so, without credit: its supplier may stay unknown.
  const comptant = estAchatComptant(original);

  const update = (changes: Partial<ApproFormState>) => setForm((current) => ({ ...current, ...changes }));

  const choisirProduit = (produit: string) => {
    const cle = normalizeLabel(produit);
    const dernier = (achats.data ?? []).find((achat) => achat.unite && normalizeLabel(achat.produit) === cle);
    update({ produit, ...(dernier?.unite && !form.unite ? { unite: dernier.unite } : {}) });
  };

  const onScan = async (source: SourceScan) => {
    setErreurScan(undefined);
    const result = await lancer(source);
    if (result.statut === 'annule') {
      return;
    }
    if (result.statut === 'erreur') {
      setErreurScan(result.message);
      return;
    }
    const precedent = scan?.lus ?? {};
    setForm((current) => appliquerScan(current, baseline, precedent, result.scan).form);
    setScan({ resultat: result.scan, lus: valeursDuScan(result.scan.champs), probleme: result.probleme });
    scroll.current?.scrollTo({ y: 0, animated: true });
  };

  // The raw text belongs to one document: a scan's, or the one the purchase was saved with.
  const texteDe = scan?.resultat.documentUri ?? original?.photoUri ?? null;
  const onPhotoChange = (photoUri: string | null) => {
    update({ photoUri, ocrRawText: photoUri !== null && photoUri === texteDe ? form.ocrRawText : null });
    if (scan && photoUri !== scan.resultat.documentUri) {
      setScan(null);
    }
  };

  const onSave = async (another: boolean) => {
    if (submitting.current) {
      return;
    }
    const result = toApproInput(form, { fournisseurFacultatif: comptant });
    if (!result.ok) {
      setErrors(result.errors);
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    submitting.current = true;
    setErrors({});
    setSaveError(undefined);
    try {
      await save.mutateAsync({ id: original?.id, input: result.input, previousPhotoUri: original?.photoUri ?? null });
      if (another) {
        const next = nextApproAfterSave(form);
        setForm(next);
        setBaseline(next);
        setScan(null);
        setErreurScan(undefined);
        setMessage(
          `Achat de ${formatDinars(result.input.valeurMillimes)} enregistré (${result.input.produit}) : vous le devez à ${result.input.fournisseurNom}.`,
        );
        scroll.current?.scrollTo({ y: 0, animated: true });
      } else {
        allowLeave();
        navigation.goBack();
      }
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  const onDelete = async () => {
    if (!original || submitting.current) {
      return;
    }
    // Counted now, not when the form opened: repayments may have been made since.
    const current = (await readAchat(original.id)) ?? original;
    const confirmed = await confirmDestructive({
      title: "Supprimer l'achat",
      message: messageSupprimerAvecCredit('cet approvisionnement', 'fait', current),
      confirmLabel: 'Supprimer',
    });
    if (!confirmed) {
      return;
    }
    submitting.current = true;
    try {
      await remove.mutateAsync(original.id);
      allowLeave();
      navigation.goBack();
    } catch (e) {
      setSaveError(errorMessage(e));
    } finally {
      submitting.current = false;
    }
  };

  const lu = (champ: Parameters<typeof etatChamp>[2]) => (scan ? etatChamp(form, scan.lus, champ) : null);

  return (
    <KeyboardAwareScreen>
      {scan ? <DocumentPanel scan={scan.resultat} /> : null}
      <FormScroll ref={scroll}>
        <Enregistre message={message} />

        {original ? null : <ScanCard onScan={onScan} enCours={enCours} erreur={erreurScan} compact={scan !== null} />}
        {scan ? <ScanBanner nonLus={champsNonLus(scan.lus)} probleme={scan.probleme} /> : null}

        <Choix options={SOURCES.map((s) => ({ cle: s.value, libelle: s.label }))} valeur={form.source} onChoix={(source) => update({ source })} />
        <Text style={field.aide}>{comptant ? 'Ancien achat payé comptant : il reste sans crédit.' : ACHAT_A_CREDIT}</Text>

        <AutoCompleteField
          label="Produit"
          value={form.produit}
          onChangeText={(produit) => update({ produit })}
          onPick={choisirProduit}
          options={produits.data ?? []}
          placeholder="Ex. : Mazout, Engrais, Semences"
          error={errors.produit}
          onNext={() => quantite.current?.focus()}
        />

        <View style={styles.group}>
          <View style={field.row}>
            <View style={styles.half}>
              <TextField
                ref={quantite}
                label="Quantité (facultatif)"
                value={form.quantite}
                onChangeText={(q) => update({ quantite: q })}
                keyboardType="decimal-pad"
                placeholder="Ex. : 20"
                error={errors.quantite}
                returnKeyType="next"
                onSubmitEditing={() => valeur.current?.focus()}
              />
            </View>
            <View style={styles.half}>
              <TextField label="Unité" value={form.unite} onChangeText={(unite) => update({ unite })} placeholder="Ex. : L" />
            </View>
          </View>
          <View style={styles.chips}>
            {UNITES.map((unite) => (
              <Chip key={unite} label={unite} selected={form.unite === unite} onPress={() => update({ unite })} />
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <TextField
            ref={valeur}
            label="Valeur"
            value={form.valeur}
            onChangeText={(v) => update({ valeur: v })}
            keyboardType="decimal-pad"
            suffix="DT"
            placeholder="Ex. : 1200 ou 1200,500"
            error={errors.valeur}
          />
          <LuSurFacture etat={lu('valeur')} format={formatValeur} onUse={(v) => update({ valeur: v })} />
        </View>

        <View style={styles.group}>
          <AutoCompleteField
            label={comptant ? 'Fournisseur (facultatif)' : 'Fournisseur'}
            value={form.fournisseurNom}
            onChangeText={(fournisseurNom) => update({ fournisseurNom })}
            options={fournisseurs.data ?? []}
            creatable
            placeholder="Qui a livré, à qui vous le devez"
            autoCapitalize="words"
            error={errors.fournisseurNom}
            onNext={() => numBl.current?.focus()}
          />
          <LuSurFacture etat={lu('fournisseurNom')} onUse={(fournisseurNom) => update({ fournisseurNom })} />
        </View>

        <View style={styles.group}>
          <TextField
            ref={numBl}
            label="N° bon de livraison (facultatif)"
            value={form.numBonLivraison}
            onChangeText={(numBonLivraison) => update({ numBonLivraison })}
            placeholder="Ex. : 4471"
            autoCapitalize="none"
          />
          <LuSurFacture etat={lu('numBonLivraison')} onUse={(numBonLivraison) => update({ numBonLivraison })} />
        </View>

        <View style={styles.group}>
          <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />
          <LuSurFacture etat={lu('date')} format={formatDateFr} onUse={(date) => update({ date })} />
        </View>

        {comptant ? null : (
          <OptionalDateField label="À payer avant le (facultatif)" value={form.dateEcheance} onChange={(dateEcheance) => update({ dateEcheance })} />
        )}

        <CaisseLiee caisseId={form.caisseId} onChange={(caisseId) => update({ caisseId })} />

        <PhotoField
          label="Photo du bon ou de la facture (facultatif)"
          value={form.photoUri}
          onChange={onPhotoChange}
          apercus={scan && form.photoUri === scan.resultat.documentUri ? scan.resultat.apercus : undefined}
        />

        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} multiline />

        {form.ocrRawText ? <TexteLu texte={form.ocrRawText} /> : null}

        {original && original.creditId !== null ? (
          <CreditState achat={original} onOpen={(creditId) => navigation.navigate('CreditDetail', { creditId })} />
        ) : null}

        {original ? (
          <BigButton compact icon="delete-outline" variant="danger" label="Supprimer l'achat" onPress={onDelete} disabled={busy} />
        ) : null}
      </FormScroll>

      <PiedFormulaire
        onEnregistrer={() => onSave(false)}
        onAutre={original ? undefined : () => onSave(true)}
        autreLabel="Enregistrer et en ajouter un autre"
        occupe={busy}
        erreur={saveError}
      />
    </KeyboardAwareScreen>
  );
}

const AUCUNE = -1;

/** R31: which caisse the achat belongs to. Only a label: nothing is taken from the caisse, the achat stays à crédit. */
function CaisseLiee({ caisseId, onChange }: { caisseId: number | null; onChange: (caisseId: number | null) => void }) {
  const caisses = useCaisses().data ?? [];
  if (caisses.length === 0) {
    return null;
  }
  return (
    <View style={field.group}>
      <Choix
        label="Caisse (facultatif)"
        options={[
          ...caisses.map((caisse) => ({ cle: caisse.id, libelle: caisse.nom, icone: 'cash-register' as const })),
          { cle: AUCUNE, libelle: 'Aucune' },
        ]}
        valeur={caisseId ?? AUCUNE}
        onChoix={(id) => onChange(id === AUCUNE ? null : id)}
      />
      <Text style={field.aide}>Simple rattachement : rien n'est retiré de la caisse, l'achat reste à crédit.</Text>
    </View>
  );
}

/** What is still owed on the purchase; payments to the supplier are recorded on its credit, in the Crédits screens. */
function CreditState({ achat, onOpen }: { achat: ApprovisionnementLigne; onOpen: (creditId: number) => void }) {
  const paye = achat.creditPayeMillimes ?? 0;
  const { creditId } = achat;
  return (
    <View style={styles.creditState}>
      <Text style={styles.creditStateText}>
        Reste à payer : {formatDinars(achat.creditResteMillimes ?? 0)}
        {paye > 0 ? ` · déjà payé : ${formatDinars(paye)}` : ''}
      </Text>
      {creditId !== null ? (
        <BigButton compact variant="secondary" icon="handshake-outline" label="Voir le crédit" onPress={() => onOpen(creditId)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs + 2 },
  half: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  creditState: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    padding: spacing.md - 4,
    gap: spacing.sm,
  },
  creditStateText: { fontFamily: fonts.semibold, fontSize: fontSize.label, color: colors.danger },
});
