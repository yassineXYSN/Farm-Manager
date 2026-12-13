import { useState } from 'react';
import { Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { SegmentedSwitch } from '../../components/SegmentedSwitch';
import { SelectModal } from '../../components/SelectModal';
import { plural } from '../../db/validate';
import { errorMessage } from '../../utils/errors';
import { useCaisses } from '../caisses/queries';
import type { FormatExport } from './partage';
import { useEnregistrerExport, useEnvoyerExport, useExporterCaisses, useExporterListe, type FichierExport } from './queries';
import { carte } from './styles';

const TOUTES = 'toutes';
const LIBELLE: Record<FormatExport, string> = { pdf: 'PDF', xlsx: 'Excel' };

/**
 * Paramètres → the caisses, the stock and the achats as a PDF (opens on any
 * phone: the one to send) or an Excel workbook (for the accountant, and to
 * import back): kept on the phone or sent.
 */
export function ExportCard() {
  const caisses = useCaisses();
  const exporter = useExporterCaisses();
  const exporterListe = useExporterListe();
  const enregistrer = useEnregistrerExport();
  const envoyer = useEnvoyerExport();
  const [format, setFormat] = useState<FormatExport>('pdf');
  const [choix, setChoix] = useState(false);
  // The file just made: it waits in the app's cache until he saves a copy or sends it.
  const [dernier, setDernier] = useState<FichierExport | null>(null);
  const liste = caisses.data ?? [];
  const occupe = exporter.isPending || exporterListe.isPending;
  const icone = format === 'pdf' ? 'file-pdf-box' : 'microsoft-excel';

  const exporterChoix = (cle: string) => {
    setChoix(false);
    setDernier(null);
    enregistrer.reset();
    const caisse = liste.find((c) => String(c.id) === cle);
    exporter.mutate(
      cle === TOUTES || !caisse
        ? { caisseIds: liste.map((c) => c.id), nomCaisse: null, format }
        : { caisseIds: [caisse.id], nomCaisse: caisse.nom, format },
      { onSuccess: setDernier },
    );
  };

  const exporterAutre = (quoi: 'stock' | 'appro') => {
    setDernier(null);
    enregistrer.reset();
    exporterListe.mutate({ quoi, format }, { onSuccess: setDernier });
  };

  return (
    <View style={carte.card}>
      <Text style={carte.title}>Exporter et envoyer</Text>
      <Text style={carte.muted}>
        {format === 'pdf'
          ? 'Les caisses, le stock et les achats en PDF : un fichier que tous les téléphones ouvrent, à envoyer par WhatsApp ou par e-mail.'
          : 'Les caisses, le stock et les achats au format Excel, à garder sur le téléphone ou à envoyer au comptable. Le stock et les achats exportés peuvent être réimportés.'}
      </Text>
      <SegmentedSwitch
        options={[
          { value: 'pdf', label: 'PDF' },
          { value: 'xlsx', label: 'Excel' },
        ]}
        value={format}
        onChange={setFormat}
      />
      <BigButton
        icon={icone}
        label={exporter.isPending ? 'Export en cours…' : liste.length === 0 ? 'Aucune caisse à exporter' : `Exporter en ${LIBELLE[format]}`}
        variant="secondary"
        onPress={() => setChoix(true)}
        disabled={occupe || liste.length === 0}
      />
      <BigButton icon="warehouse" label={`Exporter le stock en ${LIBELLE[format]}`} variant="secondary" onPress={() => exporterAutre('stock')} disabled={occupe} />
      <BigButton icon="truck-delivery-outline" label={`Exporter les achats en ${LIBELLE[format]}`} variant="secondary" onPress={() => exporterAutre('appro')} disabled={occupe} />
      {exporter.error ? <ErrorText message={errorMessage(exporter.error)} /> : null}
      {exporterListe.error ? <ErrorText message={errorMessage(exporterListe.error)} /> : null}
      {dernier ? (
        <>
          <Text style={carte.ok}>Fichier {LIBELLE[dernier.format]} créé : {dernier.nom}.</Text>
          <BigButton
            icon="content-save-outline"
            label={enregistrer.isPending ? 'Enregistrement…' : 'Enregistrer sur le téléphone'}
            onPress={() => enregistrer.mutate(dernier)}
            disabled={enregistrer.isPending}
          />
          <BigButton icon="share-variant-outline" label="Envoyer à quelqu'un" variant="secondary" onPress={() => envoyer.mutate(dernier)} disabled={envoyer.isPending} />
          {enregistrer.isSuccess && enregistrer.data ? <Text style={carte.ok}>Enregistré dans « {enregistrer.data} ».</Text> : null}
          {enregistrer.error ? <ErrorText message={errorMessage(enregistrer.error)} /> : null}
          {envoyer.error ? <ErrorText message={errorMessage(envoyer.error)} /> : null}
        </>
      ) : null}
      <SelectModal
        visible={choix}
        title="Quelles caisses ?"
        options={[
          { key: TOUTES, label: 'Toutes les caisses', sublabel: format === 'pdf' ? 'Une page par caisse, dans un seul fichier' : 'Une feuille par caisse, dans un seul fichier' },
          ...liste.map((caisse) => ({ key: String(caisse.id), label: caisse.nom, sublabel: plural(caisse.nbOperations, 'opération') })),
        ]}
        onSelect={exporterChoix}
        onClose={() => setChoix(false)}
      />
    </View>
  );
}
