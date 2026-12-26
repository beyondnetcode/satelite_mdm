import { brokerDestinations, brokerOf, hasOrganizationData, usesWebhook, type ConnectionDraft, type EntityDataset } from '../../../domain/data-connection.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

/** Con muchas entidades o destinos, el resumen nombra los primeros y dice cuántos quedan. */
const LIMIT = 4;

const shortened = (names: readonly string[]): readonly string[] => [...names.slice(0, LIMIT), ...(names.length > LIMIT ? [T.moreEntities(names.length - LIMIT)] : [])];

export function wayText(draft: ConnectionDraft): string {
  if (draft.consumption === 'api') return M.option.api.title;
  return draft.delivery === 'webhook' ? M.option.webhook.title : `${M.option.bus.title} (${T.delivery[draft.delivery]})`;
}

function datasetText({ entity, allFields, fields }: EntityDataset): string {
  return `${C.entities[entity]} (${allFields ? T.allFields : T.fieldCount(fields.length)})`;
}

/** Qué entidades se ven, con cuántos campos y de qué organizaciones. */
export function datasetsText(draft: ConnectionDraft): string {
  const scope = draft.onlySome ? T.someOrganizations(draft.organizations.length) : T.allOrganizations;
  return [...shortened(draft.datasets.map(datasetText)), ...(hasOrganizationData(draft) ? [scope] : [])].join(' · ');
}

/** Dónde deja MDM los mensajes; `null` si es el sistema del tenant quien los pide. */
export function deliveryText(draft: ConnectionDraft): string | null {
  if (usesWebhook(draft)) return draft.url;
  if (brokerOf(draft) === null) return null;
  return T.deliversTo(shortened(brokerDestinations(draft)).join(', '), draft.broker.servers.replaceAll(',', ', '));
}
