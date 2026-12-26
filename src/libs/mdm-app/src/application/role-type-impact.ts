import type { MdmGateway, RoleTypeImpact, RoleTypeImpactItem } from '@mdm/contracts';
import { IMPACT_MAX_PAGES, proposalOf } from '../domain/role-type-impact.ts';
import type { RoleTypeDraft } from '../domain/role-type-form.ts';

/** Tamaño de página al recorrer las afectadas para la descarga: el máximo que admite C-18. */
const DOWNLOAD_PAGE = 200;

/**
 * Impacto de guardar las reglas del borrador (C-18, G-604): solo los conteos (una página mínima). Devuelve `null` si no
 * se pudo leer: no calcular el impacto no debe impedir guardar, solo se pierde el aviso.
 */
export async function readRoleTypeImpact(gateway: MdmGateway, code: string, draft: RoleTypeDraft): Promise<RoleTypeImpact | null> {
  try {
    return await gateway.getRoleTypeImpact(code, proposalOf(draft, { limit: 1, cursor: null }));
  } catch {
    return null;
  }
}

/** Todas las afectadas, página a página por cursor (la lista descargable); falla si la lectura falla o se pasa del tope. */
export async function readAllAffected(gateway: MdmGateway, code: string, draft: RoleTypeDraft): Promise<readonly RoleTypeImpactItem[]> {
  const items: RoleTypeImpactItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < IMPACT_MAX_PAGES; page += 1) {
    const read: RoleTypeImpact = await gateway.getRoleTypeImpact(code, proposalOf(draft, { limit: DOWNLOAD_PAGE, cursor }));
    items.push(...read.items);
    if (!read.hasMore || read.nextCursor === null) return items;
    cursor = read.nextCursor;
  }
  throw new Error('La lista de socios de negocio afectados supera el tope de la descarga.');
}
