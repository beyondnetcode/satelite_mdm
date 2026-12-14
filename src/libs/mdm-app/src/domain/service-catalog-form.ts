import {
  SERVICE_CATALOG_CODE_PATTERN,
  SERVICE_CATALOG_NAME_MAX,
  UNIT_CODE_MAX,
  UNIT_CODE_PATTERN,
  normalizeServiceCatalogCode,
  normalizeUnitCode,
  type ServiceCatalogEntry,
  type ServiceCategoryInput,
  type UnitOfMeasure,
  type UnitOfMeasureInput,
} from '@mdm/contracts';

/**
 * Categorías de servicio y unidades de medida en la interfaz (UI-MDM-003 §6, P-SRV-04 y P-SRV-05; API-MDM-004 §3.8,
 * SC-06 a SC-15 en PROPUESTA): el estado visible de cada fila y el formulario de alta y corrección. Las reglas
 * anticipan las del contrato; el servidor decide igualmente. Devuelven el problema, no el texto.
 */

/** Los dos catálogos que se mantienen desde «Configuración». */
export type ServiceCatalogKind = 'categories' | 'units';

/** Un elemento de cualquiera de los dos: la unidad suma sus códigos UN/ECE y SUNAT. */
export type ServiceCatalogItem = ServiceCatalogEntry | UnitOfMeasure;

/** «Aduanas (CUSTOMS)»: el nombre con su código. */
export function serviceCatalogLabel(item: Pick<ServiceCatalogEntry, 'code' | 'name'>): string {
  return `${item.name} (${item.code})`;
}

/** La acción de estado que corresponde: activar lo inactivo (también lo recién creado) y desactivar lo activo. */
export type ServiceCatalogToggle = 'activate' | 'deactivate';

export function toggleOf(item: Pick<ServiceCatalogEntry, 'isActive'>): ServiceCatalogToggle {
  return item.isActive ? 'deactivate' : 'activate';
}

export interface ServiceCatalogDraft {
  /** Solo en el alta: después el código es inmutable. */
  readonly code: string;
  readonly name: string;
  /** Solo en la unidad de medida; vacío es «sin código». */
  readonly unEce20Code: string;
  readonly sunatCode: string;
}

export type ServiceCatalogField = keyof ServiceCatalogDraft;

/** Campos del formulario de cada catálogo, en su orden (el del resumen de errores). */
export const SERVICE_CATALOG_FIELDS: Readonly<Record<ServiceCatalogKind, readonly ServiceCatalogField[]>> = {
  categories: ['code', 'name'],
  units: ['code', 'name', 'unEce20Code', 'sunatCode'],
};

export type ServiceCatalogIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'too_long'; readonly max: number }
  /** El código no cumple el patrón (`*.code_invalid`). */
  | { readonly kind: 'code_format' }
  /** Ya existe en el catálogo cargado, aunque esté desactivado (`*.code_not_unique`). */
  | { readonly kind: 'taken' }
  /** Un código UN/ECE o SUNAT que no son dos o tres letras o dígitos. */
  | { readonly kind: 'unit_code_format' };

export type ServiceCatalogErrors = Partial<Readonly<Record<ServiceCatalogField, ServiceCatalogIssue>>>;

export function emptyServiceCatalogDraft(): ServiceCatalogDraft {
  return { code: '', name: '', unEce20Code: '', sunatCode: '' };
}

export function draftFromServiceCatalogItem(item: ServiceCatalogItem): ServiceCatalogDraft {
  const unit = 'unEce20Code' in item ? item : null;
  return { code: item.code, name: item.name, unEce20Code: unit?.unEce20Code ?? '', sunatCode: unit?.sunatCode ?? '' };
}

interface Rules {
  readonly kind: ServiceCatalogKind;
  readonly creating: boolean;
  /** Códigos del catálogo cargado, activos e inactivos: un código no se reutiliza. */
  readonly takenCodes: readonly string[];
}

function codeIssue(code: string, rules: Rules): ServiceCatalogIssue | null {
  if (!rules.creating) return null;
  const normalized = normalizeServiceCatalogCode(code);
  if (normalized === '') return { kind: 'required' };
  if (!SERVICE_CATALOG_CODE_PATTERN.test(normalized)) return { kind: 'code_format' };
  return rules.takenCodes.includes(normalized) ? { kind: 'taken' } : null;
}

function nameIssue(name: string): ServiceCatalogIssue | null {
  const clean = name.trim();
  if (clean === '') return { kind: 'required' };
  return clean.length > SERVICE_CATALOG_NAME_MAX ? { kind: 'too_long', max: SERVICE_CATALOG_NAME_MAX } : null;
}

function unitCodeIssue(value: string): ServiceCatalogIssue | null {
  const normalized = normalizeUnitCode(value);
  if (normalized === null) return null;
  if (normalized.length > UNIT_CODE_MAX) return { kind: 'too_long', max: UNIT_CODE_MAX };
  return UNIT_CODE_PATTERN.test(normalized) ? null : { kind: 'unit_code_format' };
}

export function validateServiceCatalogDraft(draft: ServiceCatalogDraft, rules: Rules): ServiceCatalogErrors {
  const issues: ReadonlyArray<readonly [ServiceCatalogField, ServiceCatalogIssue | null]> = [
    ['code', codeIssue(draft.code, rules)],
    ['name', nameIssue(draft.name)],
    ...(rules.kind === 'units'
      ? ([
          ['unEce20Code', unitCodeIssue(draft.unEce20Code)],
          ['sunatCode', unitCodeIssue(draft.sunatCode)],
        ] as const)
      : []),
  ];
  return Object.fromEntries(issues.filter(([, issue]) => issue !== null));
}

/** Cuerpo de SC-07 y SC-08: el `PUT` repite el código de la ruta. */
export function toServiceCategoryInput(draft: ServiceCatalogDraft): ServiceCategoryInput {
  return { code: normalizeServiceCatalogCode(draft.code), name: draft.name.trim() };
}

/** Cuerpo de SC-12 y SC-13: un código UN/ECE o SUNAT vacío viaja como `null` (quitarlo). */
export function toUnitOfMeasureInput(draft: ServiceCatalogDraft): UnitOfMeasureInput {
  return {
    code: normalizeServiceCatalogCode(draft.code),
    name: draft.name.trim(),
    unEce20Code: normalizeUnitCode(draft.unEce20Code),
    sunatCode: normalizeUnitCode(draft.sunatCode),
  };
}

export function isServiceCatalogDraftDirty(initial: ServiceCatalogDraft, draft: ServiceCatalogDraft): boolean {
  return JSON.stringify(initial) !== JSON.stringify(draft);
}
