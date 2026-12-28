import type { PartyRoleType, RoleTypeImpact, RoleTypeImpactItem, RoleTypeImpactQuery, RoleTypeImpactReason } from '@mdm/contracts';
import { toRoleTypeInput, type RoleTypeDraft } from './role-type-form.ts';

/**
 * Impacto de cambiar las reglas de un tipo de rol (C-18, API-MDM-002 0.13.0, G-604). Solo cuentan los dos datos que
 * contrastan con los roles ya otorgados: los tipos de Party admitidos y «Exige identificador fiscal vigente»
 * (`INV-PTY-06`). Cambiar nombre, descripción o código EDIFACT no afecta a nadie.
 */

/** ¿Cambió el borrador alguna de las reglas que se contrastan con los roles vigentes? */
export function rulesChanged(type: PartyRoleType, draft: RoleTypeDraft): boolean {
  const next = toRoleTypeInput(draft);
  const same = next.allowedPartyTypes.length === type.allowedPartyTypes.length && next.allowedPartyTypes.every((item) => type.allowedPartyTypes.includes(item));
  return !same || next.requiresFiscalIdentifier !== type.requiresFiscalIdentifier;
}

/** Las reglas propuestas, tal como las pide C-18: la ventana de la primera página es mínima, porque aquí solo importan los conteos. */
export function proposalOf(draft: RoleTypeDraft, window: { readonly limit: number; readonly cursor: string | null }): RoleTypeImpactQuery {
  const input = toRoleTypeInput(draft);
  return { allowedPartyTypes: input.allowedPartyTypes, requiresFiscalIdentifier: input.requiresFiscalIdentifier, ...window };
}

/** Clave estable de las reglas propuestas: si cambian, el impacto ya revisado deja de valer. */
export function proposalKey(draft: RoleTypeDraft): string {
  const input = toRoleTypeInput(draft);
  return JSON.stringify([input.allowedPartyTypes, input.requiresFiscalIdentifier]);
}

export const IMPACT_REASON_TEXT: Readonly<Record<RoleTypeImpactReason, string>> = {
  party_type_not_allowed: 'El tipo de socio de negocio ya no se admite',
  fiscal_identifier_missing: 'No tiene un identificador fiscal vigente',
};

/** Marca de orden de bytes UTF-8: sin ella, Excel lee mal las tildes. */
const BYTE_ORDER_MARK = String.fromCodePoint(0xfeff);

export const IMPACT_CSV_HEADER = ['Código', 'Razón social', 'Motivo'] as const;

/** Las celdas que un programa de hojas de cálculo tomaría por fórmula se neutralizan con una comilla. */
function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string): string {
  const text = safeCell(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV de las organizaciones afectadas: `Código, Razón social, Motivo`, con saltos `CRLF` y marca de orden de bytes para Excel. */
export function impactCsv(items: readonly RoleTypeImpactItem[]): string {
  const rows = items.map((item) => [item.code, item.legalName, item.reasons.map((reason) => IMPACT_REASON_TEXT[reason]).join('; ')]);
  return `${BYTE_ORDER_MARK}${[IMPACT_CSV_HEADER, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

/** Tope de páginas de la descarga: 100 000 organizaciones afectadas, muy por encima de lo previsible; evita un ciclo sin fin. */
export const IMPACT_MAX_PAGES = 500;

/** Resumen de una lectura de C-18 para la confirmación. */
export interface ImpactSummary {
  readonly partyCount: number;
  readonly affectedCount: number;
}

export function summaryOf(impact: Pick<RoleTypeImpact, 'partyCount' | 'affectedCount'>): ImpactSummary {
  return { partyCount: impact.partyCount, affectedCount: impact.affectedCount };
}
