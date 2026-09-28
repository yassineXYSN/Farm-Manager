import { useNavigation } from '@react-navigation/native';
import { Text, View } from 'react-native';

import { BigButton } from '../../components/BigButton';
import { ErrorText } from '../../components/ErrorText';
import { errorMessage } from '../../utils/errors';
import { resumeDonnees } from './libelles';
import { useExporterSauvegarde, useSauvegardesLocales } from './queries';
import { carte } from './styles';

function messageExport(nom: string, compte: Record<string, number>) {
  const resume = resumeDonnees(compte);
  return `Sauvegarde enregistrée : ${nom}${resume ? ` — ${resume}` : ''}. Envoyez-la hors du téléphone si ce n'est pas déjà fait.`;
}

/** Paramètres → the backup: export (then the share sheet) and the way to the restore screen. */
export function SauvegardeCard() {
  const navigation = useNavigation();
  const locales = useSauvegardesLocales();
  const exporter = useExporterSauvegarde();
  const derniere = locales.data?.find((fichier) => fichier.type === 'sauvegarde');

  return (
    <View style={carte.card}>
      <Text style={carte.title}>Sauvegarde</Text>
      <Text style={carte.muted}>
        Toutes vos données sont uniquement sur ce téléphone. Faites une sauvegarde régulièrement et envoyez-la ailleurs
        (Drive, WhatsApp, e-mail…) : si le téléphone est perdu, c'est elle qui permet de tout retrouver.
      </Text>
      <Text style={derniere ? carte.text : carte.danger}>
        {derniere ? `Dernière sauvegarde : ${derniere.libelle.replace('Sauvegarde du ', 'le ')}` : 'Aucune sauvegarde pour l’instant.'}
      </Text>
      <BigButton
        icon="content-save-outline"
        label={exporter.isPending ? 'Sauvegarde en cours…' : 'Exporter une sauvegarde'}
        onPress={() => exporter.mutate()}
        disabled={exporter.isPending}
      />
      {exporter.isSuccess ? <Text style={carte.ok}>{messageExport(exporter.data.nom, exporter.data.compte)}</Text> : null}
      {exporter.error ? <ErrorText message={errorMessage(exporter.error)} /> : null}
      <BigButton
        icon="backup-restore"
        label="Restaurer une sauvegarde"
        variant="secondary"
        onPress={() => navigation.navigate('Restauration')}
      />
    </View>
  );
}
