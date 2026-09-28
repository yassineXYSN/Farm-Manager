import { useState } from 'react';
import { Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { SelectModal } from '../../components/SelectModal';
import { plural } from '../../db/validate';
import { errorMessage } from '../../utils/errors';
import { useCaisses } from '../caisses/queries';
import { useExporterExcel } from './queries';
import { carte } from './styles';

const TOUTES = 'toutes';

/** Paramètres → the caisses as an Excel workbook: all of them, or one. */
export function ExcelCard() {
  const caisses = useCaisses();
  const exporter = useExporterExcel();
  const [choix, setChoix] = useState(false);
  const liste = caisses.data ?? [];

  const exporterChoix = (cle: string) => {
    setChoix(false);
    const caisse = liste.find((c) => String(c.id) === cle);
    exporter.mutate(
      cle === TOUTES || !caisse
        ? { caisseIds: liste.map((c) => c.id), nomCaisse: null }
        : { caisseIds: [caisse.id], nomCaisse: caisse.nom },
    );
  };

  return (
    <View style={carte.card}>
      <Text style={carte.title}>Export Excel</Text>
      <Text style={carte.muted}>
        Les caisses au format Excel (Date, Désignation, Rubrique, Entrée, Dépenses, Solde), à ouvrir ou à envoyer au
        comptable.
      </Text>
      <BigButton
        icon="microsoft-excel"
        label={exporter.isPending ? 'Export en cours…' : liste.length === 0 ? 'Aucune caisse à exporter' : 'Exporter les caisses en Excel'}
        variant="secondary"
        onPress={() => setChoix(true)}
        disabled={exporter.isPending || liste.length === 0}
      />
      {exporter.isSuccess ? <Text style={carte.ok}>Fichier Excel créé : {exporter.data.nom}.</Text> : null}
      {exporter.error ? <ErrorText message={errorMessage(exporter.error)} /> : null}
      <SelectModal
        visible={choix}
        title="Quelles caisses ?"
        options={[
          { key: TOUTES, label: 'Toutes les caisses', sublabel: 'Une feuille par caisse, dans un seul fichier' },
          ...liste.map((caisse) => ({ key: String(caisse.id), label: caisse.nom, sublabel: plural(caisse.nbOperations, 'opération') })),
        ]}
        onSelect={exporterChoix}
        onClose={() => setChoix(false)}
      />
    </View>
  );
}
