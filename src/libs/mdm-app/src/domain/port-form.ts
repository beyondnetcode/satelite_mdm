import { ASSIGNABLE_TRADE_FUNCTIONS, GEO_REASON_MAX, PLACE_NAME_MAX, isUsableInTradeDocuments, type TradeFunction, type UneceStatus } from '@mdm/contracts';

/**
 * Formulario de un puerto (D-CEX-10; US-CEX-022 y 023; API-MDM-003 §5.5, TL-02 y TL-04). La interfaz anticipa las reglas
 * del contrato y el servidor decide igualmente. Devuelven el problema, no el texto: el texto es de la presentación.
 */

/** Los tres últimos caracteres de un UN/LOCODE: letras o dígitos del 2 al 9 (`PE1AB` no vale). */
const LOCATION_PART = /^[A-Z2-9]{3}$/;
const IATA = /^[A-Z]{3}$/;
const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const PORT_NAME_MAX = PLACE_NAME_MAX;
export const PORT_REASON_MAX = GEO_REASON_MAX;

/** Funciones que se ofrecen a mano: «Frontera (heredada)» solo llega por importación. */
export const PORT_FUNCTION_CHOICES: readonly TradeFunction[] = ASSIGNABLE_TRADE_FUNCTIONS;

/** Lo que se edita en la corrección (TL-04). */
export interface PortAttributesDraft {
  readonly functions: readonly TradeFunction[];
  readonly uneceStatus: UneceStatus | null;
  /** `aaaa-mm-dd` o vacío. */
  readonly uneceStatusDate: string;
  readonly iataCode: string;
  readonly reason: string;
}

/** Lo que se pide en el alta (TL-02): además, el país, el UN/LOCODE, el nombre y la división. */
export interface NewPortDraft extends PortAttributesDraft {
  readonly countryCode: string | null;
  /** Los tres caracteres que siguen al país. */
  readonly locationPart: string;
  readonly officialName: string;
  readonly parentId: string | null;
}

export type PortField = 'countryCode' | 'locationPart' | 'officialName' | 'parentId' | 'functions' | 'uneceStatus' | 'uneceStatusDate' | 'iataCode' | 'reason';
export type PortIssue = 'required' | 'format' | 'too_long';
export type PortIssues = Partial<Readonly<Record<PortField, PortIssue>>>;

/** Mayúsculas y sin espacios, como lo normaliza el servidor. */
export function normalizeLocationPart(value: string): string {
  return value.toUpperCase().replace(/\s+/g, '').slice(0, 3);
}

/** El UN/LOCODE completo: el país fijo y los tres caracteres escritos. */
export function unLocodeOf(countryCode: string, locationPart: string): string {
  return `${countryCode}${normalizeLocationPart(locationPart)}`;
}

function attributeIssues(draft: PortAttributesDraft): PortIssues {
  const iata = draft.iataCode.trim().toUpperCase();
  const reason = draft.reason.trim();
  return {
    ...(draft.functions.length === 0 ? { functions: 'required' as const } : {}),
    ...(draft.uneceStatus === null ? { uneceStatus: 'required' as const } : {}),
    ...(draft.uneceStatusDate !== '' && !CIVIL_DATE.test(draft.uneceStatusDate) ? { uneceStatusDate: 'format' as const } : {}),
    ...(iata !== '' && !IATA.test(iata) ? { iataCode: 'format' as const } : {}),
    ...(reason === '' ? { reason: 'required' as const } : reason.length > PORT_REASON_MAX ? { reason: 'too_long' as const } : {}),
  };
}

export function validatePortAttributes(draft: PortAttributesDraft): PortIssues {
  return attributeIssues(draft);
}

/** El alta exige además la fecha del estado UNECE (API-MDM-003 0.6.1). */
export function validateNewPort(draft: NewPortDraft): PortIssues {
  const name = draft.officialName.trim();
  const part = normalizeLocationPart(draft.locationPart);
  return {
    ...(draft.countryCode === null ? { countryCode: 'required' as const } : {}),
    ...(part === '' ? { locationPart: 'required' as const } : LOCATION_PART.test(part) ? {} : { locationPart: 'format' as const }),
    ...(name === '' ? { officialName: 'required' as const } : name.length > PORT_NAME_MAX ? { officialName: 'too_long' as const } : {}),
    ...(draft.parentId === null ? { parentId: 'required' as const } : {}),
    ...attributeIssues(draft),
    ...(draft.uneceStatusDate === '' ? { uneceStatusDate: 'required' as const } : {}),
  };
}

/** ¿Quedará válido para documentos con este estado UNECE y estas funciones? La ayuda lo dice antes de guardar. */
export function willBeUsable(uneceStatus: UneceStatus | null, functions: readonly TradeFunction[]): boolean {
  return isUsableInTradeDocuments('Active', uneceStatus, functions);
}

/** Alterna una función de la lista conservando el orden del contrato. */
export function toggleFunction(functions: readonly TradeFunction[], item: TradeFunction): readonly TradeFunction[] {
  const next = functions.includes(item) ? functions.filter((value) => value !== item) : [...functions, item];
  return PORT_FUNCTION_CHOICES.filter((value) => next.includes(value)).concat(next.filter((value) => !PORT_FUNCTION_CHOICES.includes(value)));
}
