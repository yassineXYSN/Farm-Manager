import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigButton } from '../../components/BigButton';
import { Chip } from '../../components/Chip';
import { confirmDestructive } from '../../components/confirm';
import { DateField } from '../../components/DateField';
import { ErrorText } from '../../components/ErrorText';
import { KeyboardAwareScreen } from '../../components/KeyboardAwareScreen';
import { Loading } from '../../components/Loading';
import { OptionalDateField } from '../../components/OptionalDateField';
import { PhotoField } from '../../components/PhotoField';
import { RecordUnavailable } from '../../components/RecordUnavailable';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { TextField } from '../../components/TextField';
import type { ApprovisionnementLigne } from '../../db/approvisionnement';
import type { RootStackParamList } from '../../navigation/types';
import { useConfirmLeave } from '../../navigation/useConfirmLeave';
import { colors, fontSize, radius, spacing } from '../../theme';
import { formatDinars, parseDinars } from '../../utils/currency';
import { formatDateFr, todayIso } from '../../utils/dates';
import { errorMessage } from '../../utils/errors';
import { hasUnsavedChanges } from '../../utils/forms';
import { suggestions } from '../../utils/suggestions';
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
  emptyApproForm,
  fromAppro,
  nextApproAfterSave,
  toApproInput,
  type ApproFormErrors,
  type ApproFormState,
  type ModePaiement,
  SOURCES,
} from './approForm';
import { CaisseAchatField } from './CaisseAchatField';
import {
  useApprovisionnement,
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

const MODES: { value: ModePaiement; label: string; color: string }[] = [
  { value: 'comptant', label: 'Comptant', color: colors.primary },
  { value: 'credit', label: 'À crédit', color: colors.danger },
];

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
  const [savedMessage, setSavedMessage] = useState(false);
  const scroll = useRef<ScrollView>(null);
  // Set synchronously on the first tap: React Query reports "pending" a tick
  // later, and a quick double tap must not save the purchase twice.
  const submitting = useRef(false);
  const save = useSaveApprovisionnement();
  const remove = useDeleteApprovisionnement();
  const readAchat = useReadApprovisionnement();
  const fournisseurs = useFournisseurs();
  const produits = useProduits();
  const { lancer, enCours } = useScanFacture();
  // The scan on the form (a new purchase only): nothing of it is saved before "Enregistrer".
  const [scan, setScan] = useState<ScanEnCours | null>(null);
  const [erreurScan, setErreurScan] = useState<string>();
  const busy = save.isPending || remove.isPending || enCours !== null;
  // Edge to edge: the last button must scroll clear of the system navigation bar.
  const bottomInset = useSafeAreaInsets().bottom;

  useEffect(() => {
    if (!savedMessage) {
      return;
    }
    const timer = setTimeout(() => setSavedMessage(false), 2500);
    return () => clearTimeout(timer);
  }, [savedMessage]);

  const update = (changes: Partial<ApproFormState>) => setForm((current) => ({ ...current, ...changes }));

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
    const result = toApproInput(form);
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
        setSavedMessage(true);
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

  const credit = form.mode === 'credit';
  const lu = (champ: Parameters<typeof etatChamp>[2]) => (scan ? etatChamp(form, scan.lus, champ) : null);

  return (
    <KeyboardAwareScreen>
      {scan ? <DocumentPanel scan={scan.resultat} /> : null}
      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + bottomInset }]}
        keyboardShouldPersistTaps="handled"
      >
        {savedMessage ? (
          <Text style={styles.saved} accessibilityLiveRegion="polite">
            Achat enregistré. Vous pouvez saisir le suivant.
          </Text>
        ) : null}

        {original ? null : <ScanCard onScan={onScan} enCours={enCours} erreur={erreurScan} compact={scan !== null} />}
        {scan ? <ScanBanner nonLus={champsNonLus(scan.lus)} probleme={scan.probleme} /> : null}

        <SegmentedSwitch options={SOURCES} value={form.source} onChange={(source) => update({ source })} />

        <View style={styles.group}>
          <DateField label="Date" value={form.date} onChange={(date) => update({ date })} />
          <LuSurFacture etat={lu('date')} format={formatDateFr} onUse={(date) => update({ date })} />
        </View>

        <View style={styles.group}>
          <TextField
            label="Produit"
            value={form.produit}
            onChangeText={(produit) => update({ produit })}
            placeholder="Ex. : Mazout, Engrais, Semences"
            error={errors.produit}
          />
          <View style={styles.chips}>
            {suggestions(produits.data ?? [], form.produit).map((nom) => (
              <Chip key={nom} label={nom} icon="package-variant-closed" onPress={() => update({ produit: nom })} />
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <View style={styles.row}>
            <View style={styles.half}>
              <TextField
                label="Quantité (facultatif)"
                value={form.quantite}
                onChangeText={(quantite) => update({ quantite })}
                keyboardType="decimal-pad"
                placeholder="Ex. : 20"
                error={errors.quantite}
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
            label="Valeur"
            value={form.valeur}
            onChangeText={(valeur) => update({ valeur })}
            keyboardType="decimal-pad"
            suffix="DT"
            placeholder="Ex. : 1200 ou 1200,500"
            error={errors.valeur}
          />
          <LuSurFacture etat={lu('valeur')} format={formatValeur} onUse={(valeur) => update({ valeur })} />
        </View>

        <View style={styles.group}>
          <TextField
            label="N° bon de livraison (facultatif)"
            value={form.numBonLivraison}
            onChangeText={(numBonLivraison) => update({ numBonLivraison })}
            placeholder="Ex. : 4471"
            autoCapitalize="none"
          />
          <LuSurFacture etat={lu('numBonLivraison')} onUse={(numBonLivraison) => update({ numBonLivraison })} />
        </View>

        <View style={styles.group}>
          <TextField
            label={credit ? 'Fournisseur' : 'Fournisseur (facultatif)'}
            value={form.fournisseurNom}
            onChangeText={(fournisseurNom) => update({ fournisseurNom })}
            placeholder="Qui a livré"
            autoCapitalize="words"
            error={errors.fournisseurNom}
          />
          <LuSurFacture etat={lu('fournisseurNom')} onUse={(fournisseurNom) => update({ fournisseurNom })} />
          <View style={styles.chips}>
            {suggestions(fournisseurs.data ?? [], form.fournisseurNom).map((nom) => (
              <Chip key={nom} label={nom} icon="account-outline" onPress={() => update({ fournisseurNom: nom })} />
            ))}
          </View>
        </View>

        <SegmentedSwitch options={MODES} value={form.mode} onChange={(mode) => update({ mode })} />

        {credit ? (
          <>
            <View style={styles.group}>
              <TextField
                label="Montant à crédit"
                value={form.montantCredit}
                onChangeText={(montantCredit) => update({ montantCredit })}
                keyboardType="decimal-pad"
                suffix="DT"
                placeholder="Ce qui reste à payer"
                error={errors.montantCredit}
              />
              <View style={styles.chips}>
                <Chip icon="equal" label="Tout à crédit" onPress={() => update({ montantCredit: form.valeur })} />
              </View>
            </View>
            <OptionalDateField
              label="À payer avant le (facultatif)"
              value={form.dateEcheance}
              onChange={(dateEcheance) => update({ dateEcheance })}
            />
          </>
        ) : null}

        {form.source === 'interne' ? (
          <CaisseAchatField caisseId={form.caisseId} rubriqueId={form.rubriqueId} produit={form.produit} onChange={update} />
        ) : null}

        <PhotoField
          label="Photo du bon ou de la facture (facultatif)"
          value={form.photoUri}
          onChange={onPhotoChange}
          apercus={scan && form.photoUri === scan.resultat.documentUri ? scan.resultat.apercus : undefined}
        />

        <TextField label="Note (facultatif)" value={form.note} onChangeText={(note) => update({ note })} multiline />

        {form.ocrRawText ? <TexteLu texte={form.ocrRawText} /> : null}

        {/* What is owed on the saved purchase; hidden once switched to Comptant, which would contradict it. */}
        {credit && original && original.creditId !== null ? (
          <CreditState achat={original} onOpen={(creditId) => navigation.navigate('CreditDetail', { creditId })} />
        ) : null}

        {saveError ? <ErrorText message={saveError} /> : null}

        <BigButton icon="content-save-outline" label="Enregistrer" onPress={() => onSave(false)} disabled={busy} />
        {original ? (
          <BigButton icon="delete-outline" variant="danger" label="Supprimer l'achat" onPress={onDelete} disabled={busy} />
        ) : (
          <BigButton
            icon="content-save-move-outline"
            variant="secondary"
            label="Enregistrer et ajouter un autre"
            onPress={() => onSave(true)}
            disabled={busy}
          />
        )}
      </ScrollView>
    </KeyboardAwareScreen>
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
        <BigButton variant="secondary" icon="handshake-outline" label="Voir le crédit" onPress={() => onOpen(creditId)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.md, gap: spacing.lg },
  group: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  saved: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.success,
    backgroundColor: colors.selected,
    borderRadius: radius,
    padding: spacing.md,
  },
  creditState: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.md,
  },
  creditStateText: { fontSize: fontSize.body, fontWeight: '600', color: colors.danger },
});
