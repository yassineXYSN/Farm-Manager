import type { Migration } from '../migrate';
import { schema } from './001_schema';
import { seedRubriques } from './002_seed_rubriques';
import { removeOrphanClients } from './003_remove_orphan_clients';
import { creditsStandalone } from './004_credits_standalone';
import { parametres } from './005_parametres';
import { approCaisse } from './006_appro_caisse';
import { stockEmployes } from './007_stock_employes';
import { versementCaisse } from './008_versement_caisse';
import { caisseGlobale } from './009_caisse_globale';
import { achatsDetaches } from './010_achats_detaches';
import { plusieursCaissesGlobales } from './011_plusieurs_caisses_globales';

// Append only. Never edit a migration that has shipped to the phone: add a new one.
export const MIGRATIONS: Migration[] = [schema, seedRubriques, removeOrphanClients, creditsStandalone, parametres, approCaisse, stockEmployes, versementCaisse, caisseGlobale, achatsDetaches, plusieursCaissesGlobales];
