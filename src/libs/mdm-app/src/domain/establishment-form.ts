import { ESTABLISHMENT_PURPOSE_CODES, normalizeCode, type AddressField, type Establishment, type EstablishmentInput, type EstablishmentPurpose, type EstablishmentPurposeCode, type EstablishmentStatusFilter, type LocatedEstablishmentInput, type OpenEstablishmentRequest } from '@mdm/contracts';

/**
 * Una sede con la forma de un establecimiento, sin el socio que la contiene: el formulario y sus reglas no dependen de él.
 * Los propósitos (D-074) y el sitio registrado (ADR-MDM-003) pueden faltar si el servidor es anterior.
 */
export type SiteRecord = Omit<Establishment, 'partyId' | 'redactedFields' | 'purposes' | 'locationId' | 'location'> & Partial<Pick<Establishment, 'purposes' | 'locationId' | 'location'>>;
import { checkText, type FieldIssue } from './field-rules.ts';

/** Estado del establecimiento (UI-MDM-001 §2.3). «Principal» es un atributo aparte, no un estado. */
export type EstablishmentState = { readonly kind: 'active' } | { readonly kind: 'inactive' } | { readonly kind: 'closed'; readonly closedAt: string | null };

export function establishmentState(establishment: Pick<Establishment, 'isActive' | 'isClosed' | 'closedAt'>): EstablishmentState {
  if (establishment.isClosed) return { kind: 'closed', closedAt: establishment.closedAt };
  return establishment.isActive ? { kind: 'active' } : { kind: 'inactive' };
}

/** Órdenes por elemento (US-MDM-009 y 010). Uno cerrado no admite ninguna (`INV-PTY-10`). */
export type EstablishmentRowCommand = 'editEstablishment' | 'deactivateEstablishment' | 'reactivateEstablishment' | 'closeEstablishment';

export function establishmentRowCommands(establishment: Pick<Establishment, 'isActive' | 'isClosed'>): readonly EstablishmentRowCommand[] {
  if (establishment.isClosed) return [];
  return establishment.isActive
    ? ['editEstablishment', 'deactivateEstablishment', 'closeEstablishment']
    : ['editEstablishment', 'reactivateEstablishment', 'closeEstablishment'];
}

/** Filtro de la sección: `null` es «Todos» (P-16 sin `status`). */
export type EstablishmentFilter = EstablishmentStatusFilter | null;

/** Principal activo de la Party (`INV-PTY-09`), sin contar `exceptId` (el que se edita). */
export function findActivePrincipal<T extends SiteRecord>(establishments: readonly T[], exceptId: string | null): T | undefined {
  return establishments.find((item) => item.id !== exceptId && item.isPrincipal && item.isActive && !item.isClosed);
}

// D-MDM-05 «Abrir o editar establecimiento» (US-MDM-009). Longitudes del OpenAPI (`EstablishmentInput`, `Address`).

export const ESTABLISHMENT_LIMITS = {
  code: 100,
  name: 200,
  line1: 200,
  line2: 200,
  postalCode: 20,
  reference: 200,
  city: 100,
  region: 100,
} as const satisfies Partial<Record<keyof EstablishmentDraft, number>>;

/** Longitud máxima de un campo de texto del borrador, si la tiene. */
export function textLimit(field: keyof EstablishmentDraft): number | undefined {
  const limits: Readonly<Partial<Record<keyof EstablishmentDraft, number>>> = ESTABLISHMENT_LIMITS;
  return limits[field];
}

/**
 * Textos de una sede anterior a 0.5.0 (D-074) que aún no tiene lugar: la interfaz no los edita, pero los reenvía
 * mientras no se elija un lugar, para no borrarlos al cambiar otro dato (el servidor los admite sin `geoPlaceId`).
 */
export interface PreviousAddressText {
  readonly ubigeo: string | null;
  readonly department: string | null;
  readonly province: string | null;
  readonly district: string | null;
}

const NO_PREVIOUS_TEXT: PreviousAddressText = { ubigeo: null, department: null, province: null, district: null };

export interface EstablishmentDraft {
  /** `true`: usa un sitio registrado y su dirección es la de él; `false`: escribe la suya. */
  readonly usesLocation: boolean;
  /** Sitio registrado (ADR-MDM-003), `''` sin elegir. */
  readonly locationId: string;
  readonly code: string;
  readonly kindCode: string;
  readonly name: string;
  readonly taxEstablishmentCode: string;
  readonly isPrincipal: boolean;
  readonly line1: string;
  readonly line2: string;
  /** Lugar del nivel de dirección (distrito en Perú), `''` sin elegir. Los textos se derivan de él en el servidor. */
  readonly geoPlaceId: string;
  /** Lugares elegidos en los niveles superiores (departamento, provincia), de arriba abajo. */
  readonly ancestorIds: readonly string[];
  readonly postalCode: string;
  /** País sin escalera territorial: la ciudad y la región en texto libre sin catálogo (O8). Se envían como `localityText` y `administrativeAreaText`. */
  readonly city: string;
  readonly region: string;
  readonly countryCode: string;
  readonly reference: string;
  readonly previousText: PreviousAddressText;
  /** Para qué sirve la dirección (D-074), en el orden del vocabulario. */
  readonly purposes: readonly EstablishmentPurpose[];
}

export type EstablishmentDraftField = Exclude<keyof EstablishmentDraft, 'ancestorIds' | 'previousText' | 'usesLocation'>;

/**
 * En el orden del formulario: el resumen de errores los lista así. En «Ubicación» el país va primero y después la
 * cascada y las líneas (D-1056): el país decide la escalera territorial.
 */
export const ESTABLISHMENT_DRAFT_FIELDS: readonly EstablishmentDraftField[] = [
  'code',
  'kindCode',
  'name',
  'taxEstablishmentCode',
  'isPrincipal',
  'purposes',
  'locationId',
  'countryCode',
  'geoPlaceId',
  'region',
  'city',
  'line1',
  'line2',
  'postalCode',
  'reference',
];

/**
 * El país de reserva de los formularios: con el que nacen cuando el tenant aún no eligió su región (el de
 * Organización). Se lee con `useTenantCountry`. NO decide ninguna regla: eso lo da la escalera del país (G-781).
 */
export const FALLBACK_COUNTRY_CODE = 'PE';

/** El país del código de establecimiento anexo: lo asigna SUNAT, así que solo existe en Perú (D-100). */
const TAX_ESTABLISHMENT_COUNTRY = 'PE';

/**
 * ¿Se muestra el anexo SUNAT de una sede? En Perú, siempre; en otro país, solo si ya tiene uno guardado, para que se vea
 * y se pueda quitar en vez de perderse sin aviso (D-100).
 */
export function hasTaxEstablishmentCode(countryCode: string, savedCode: string | null): boolean {
  return normalizeCountry(countryCode) === TAX_ESTABLISHMENT_COUNTRY || (savedCode ?? '') !== '';
}

/** Lugar con el que se precarga la cascada de una sede nueva: el de la ubicación de la organización (D-1057). */
export interface DefaultPlace {
  readonly ancestorIds: readonly string[];
  readonly geoPlaceId: string;
}

/**
 * Borrador de una sede nueva. `defaultCountryCode` es el país de la organización (su ubicación propia, D-1057, o el
 * derivado de su identificador primario vigente, D-1056) o, si no lo tiene, `FALLBACK_COUNTRY_CODE`; la persona lo
 * cambia de forma explícita. `defaultPlace` precarga la cascada con el lugar de la ubicación de la organización; la
 * persona completa o cambia los niveles.
 */
export function emptyEstablishmentDraft(defaultCountryCode: string = FALLBACK_COUNTRY_CODE, defaultPlace: DefaultPlace | null = null): EstablishmentDraft {
  return {
    usesLocation: false,
    locationId: '',
    code: '',
    kindCode: '',
    name: '',
    taxEstablishmentCode: '',
    isPrincipal: false,
    line1: '',
    line2: '',
    geoPlaceId: defaultPlace?.geoPlaceId ?? '',
    ancestorIds: defaultPlace?.ancestorIds ?? [],
    postalCode: '',
    city: '',
    region: '',
    countryCode: defaultCountryCode,
    reference: '',
    previousText: NO_PREVIOUS_TEXT,
    purposes: [],
  };
}

const purposesKey = (purposes: readonly EstablishmentPurpose[]): string => purposes.map((item) => `${item.purposeCode}:${String(item.isDefault)}`).toSorted().join('|');

/** Marca o desmarca un propósito; desmarcarlo quita también su «por omisión». */
export function withPurpose(purposes: readonly EstablishmentPurpose[], code: EstablishmentPurposeCode, next: { readonly isDefault: boolean } | null): readonly EstablishmentPurpose[] {
  return ESTABLISHMENT_PURPOSE_CODES.flatMap((purposeCode) => {
    if (purposeCode === code) return next === null ? [] : [{ purposeCode, isDefault: next.isDefault }];
    return purposes.filter((item) => item.purposeCode === purposeCode);
  });
}

/** Otra sede activa que ya es la de omisión para un propósito (`INV-PTY-36`), sin contar la que se edita. */
export function findDefaultFor<T extends SiteRecord>(sites: readonly T[], code: EstablishmentPurposeCode, exceptId: string | null): T | undefined {
  return sites.find((site) => site.id !== exceptId && site.isActive && !site.isClosed && (site.purposes ?? []).some((item) => item.purposeCode === code && item.isDefault));
}

/** `true` si el borrador cambió respecto de `initial` (incluye la selección en cascada). */
export function isEstablishmentDraftDirty(initial: EstablishmentDraft, draft: EstablishmentDraft): boolean {
  return initial.usesLocation !== draft.usesLocation || ESTABLISHMENT_DRAFT_FIELDS.some((key) => key !== 'purposes' && initial[key] !== draft[key]) || purposesKey(initial.purposes) !== purposesKey(draft.purposes) || initial.ancestorIds.join('|') !== draft.ancestorIds.join('|');
}

/** Lugar propuesto para una sede sin lugar, resuelto desde su ubigeo guardado. */
export interface PlaceSuggestion {
  readonly geoPlaceId: string;
  /** Lugares de los niveles superiores (departamento, provincia), de arriba abajo. */
  readonly ancestorIds: readonly string[];
}

/**
 * Borrador para editar: lo nulo del contrato es texto vacío en el formulario. `ancestorIds` son los lugares de los
 * niveles superiores del lugar de la sede (los da la ficha del lugar); sin ellos, la cascada parte vacía.
 */
export function draftFromEstablishment(establishment: SiteRecord, ancestorIds: readonly string[] = [], suggestion: PlaceSuggestion | null = null): EstablishmentDraft {
  const { address } = establishment;
  return {
    usesLocation: (establishment.locationId ?? null) !== null,
    locationId: establishment.locationId ?? '',
    code: establishment.code,
    kindCode: establishment.kindCode,
    name: establishment.name,
    taxEstablishmentCode: establishment.taxEstablishmentCode ?? '',
    isPrincipal: establishment.isPrincipal,
    line1: address.line1,
    line2: address.line2 ?? '',
    ...placeFields(establishment, ancestorIds, suggestion),
    ...freeTexts(address),
    postalCode: address.postalCode ?? '',
    countryCode: address.countryCode,
    reference: address.reference ?? '',
    purposes: establishment.purposes ?? [],
  };
}

/** Sin lugar, los textos de la sede (ciudad = distrito, región = departamento) siguen editables si el país no tiene escalera (O8). */
function freeTexts(address: Establishment['address']): Pick<EstablishmentDraft, 'city' | 'region'> {
  const free = address.geoPlaceId === null;
  return { city: free ? (address.localityText ?? address.district ?? '') : '', region: free ? (address.administrativeAreaText ?? address.department ?? '') : '' };
}

type PlaceFields = Pick<EstablishmentDraft, 'geoPlaceId' | 'ancestorIds' | 'previousText'>;

/**
 * Lugar del borrador: el de la sede si lo tiene; si no, el propuesto desde su ubigeo (G-761, U8: llega preseleccionado
 * y la persona lo confirma); si tampoco, la cascada vacía y el texto anterior, que se reenvía mientras no se elija uno.
 */
function placeFields(establishment: SiteRecord, ancestorIds: readonly string[], suggestion: PlaceSuggestion | null): PlaceFields {
  const { address } = establishment;
  if (address.geoPlaceId !== null) return { geoPlaceId: address.geoPlaceId, ancestorIds, previousText: NO_PREVIOUS_TEXT };
  if (suggestion !== null) return { geoPlaceId: suggestion.geoPlaceId, ancestorIds: suggestion.ancestorIds, previousText: NO_PREVIOUS_TEXT };
  return { geoPlaceId: '', ancestorIds: [], previousText: { ubigeo: address.ubigeo, department: address.department, province: address.province, district: address.district } };
}

const TAX_ESTABLISHMENT_CODE = /^[0-9]{4}$/;
const COUNTRY = /^[A-Z]{2}$/;

export interface EstablishmentRules {
  /** Al editar, el código es inmutable y no se valida. */
  readonly creating: boolean;
  /** Códigos ya usados en la Party, aunque estén cerrados (`INV-PTY-08`). */
  readonly takenCodes: readonly string[];
  /** Al editar: la sede ya tiene lugar (no se puede volver al texto en un país con escalera, `address.geo_place.required`). */
  readonly hadPlace: boolean;
  /** G-781: el país de la dirección declara una escalera territorial con nivel de dirección, y por eso el lugar es obligatorio. */
  readonly countryHasLadder: boolean;
  /** Lo que exige el formato de dirección del país (CO-08); vacío si aún no se conoce. */
  readonly requiredFields: readonly AddressField[];
}

/** Reglas de la Party y de la sede que se edita (`null` al abrir una nueva). */
export function establishmentRulesFor(establishments: readonly SiteRecord[], editing: SiteRecord | null, country: Pick<EstablishmentRules, 'countryHasLadder' | 'requiredFields'>): EstablishmentRules {
  return {
    ...country,
    creating: editing === null,
    takenCodes: establishments.map((item) => normalizeCode(item.code)),
    hadPlace: editing !== null && editing.address.geoPlaceId !== null,
  };
}

function optional(value: string, max: number): FieldIssue | null {
  return checkText(value, { required: false, max });
}

function codeIssue(draft: EstablishmentDraft, rules: EstablishmentRules): FieldIssue | null {
  if (!rules.creating) return null;
  const issue = checkText(draft.code, { required: true, max: ESTABLISHMENT_LIMITS.code });
  if (issue !== null) return issue;
  return rules.takenCodes.includes(normalizeCode(draft.code)) ? { kind: 'taken' } : null;
}

/** Anexo SUNAT: opcional, cuatro dígitos (G-576). */
function taxCodeIssue(value: string): FieldIssue | null {
  const clean = value.trim();
  return clean !== '' && !TAX_ESTABLISHMENT_CODE.test(clean) ? { kind: 'format' } : null;
}

/**
 * Lugar de la dirección (D-074, API-MDM-002 0.9.0 §5.5): obligatorio en el alta cuando el país declara una escalera
 * territorial (G-781) y al editar una sede que ya lo tiene; opcional en las sedes anteriores y en los países sin escalera.
 */
function placeIssue(draft: EstablishmentDraft, rules: EstablishmentRules): FieldIssue | null {
  return draft.geoPlaceId === '' && isPlaceRequired(rules) ? { kind: 'required' } : null;
}

/** El lugar es obligatorio (§5.5, reglas 2 y 3): el país declara escalera, en el alta o en el cambio de una sede que ya lo tiene. */
export function isPlaceRequired(rules: Pick<EstablishmentRules, 'creating' | 'hadPlace' | 'countryHasLadder'>): boolean {
  return rules.countryHasLadder && (rules.creating || rules.hadPlace);
}

/**
 * Lo que cambia en el borrador al escribir el país: otro país es otra escalera territorial, así que lo elegido en la
 * cascada deja de valer.
 */
export function countryPatch(draft: EstablishmentDraft, value: string): Partial<EstablishmentDraft> {
  if (normalizeCountry(value) === normalizeCountry(draft.countryCode)) return { countryCode: value };
  // Otra escalera, otros textos anteriores: el ubigeo y la provincia del país anterior no viajan al nuevo (la ciudad y la región sí, son libres).
  return { countryCode: value, geoPlaceId: '', ancestorIds: [], previousText: NO_PREVIOUS_TEXT };
}

/** Campo del formulario → parte de la dirección del formato del país. */
const FORMAT_FIELD = { city: 'locality', region: 'administrativeArea', postalCode: 'postalCode' } as const satisfies Partial<Record<EstablishmentDraftField, AddressField>>;

/** ¿El formato del país exige este campo? La ciudad y la región solo se escriben sin lugar ni escalera: con ella, las da el lugar. */
export function isFormatRequired(draft: Pick<EstablishmentDraft, 'geoPlaceId'>, rules: Pick<EstablishmentRules, 'countryHasLadder' | 'requiredFields'>, field: keyof typeof FORMAT_FIELD): boolean {
  if (field !== 'postalCode' && (rules.countryHasLadder || draft.geoPlaceId !== '')) return false;
  return rules.requiredFields.includes(FORMAT_FIELD[field]);
}

function formatIssue(draft: EstablishmentDraft, rules: EstablishmentRules, field: keyof typeof FORMAT_FIELD): FieldIssue | null {
  return checkText(draft[field], { required: isFormatRequired(draft, rules, field), max: ESTABLISHMENT_LIMITS[field] });
}

function countryIssue(country: string): FieldIssue | null {
  if (country === '') return { kind: 'required' };
  return COUNTRY.test(country) ? null : { kind: 'format' };
}

/** Problemas locales (UX-MDM-001 §6.3). El aviso de principal no es un error: no bloquea el envío. */
export function validateEstablishmentDraft(draft: EstablishmentDraft, rules: EstablishmentRules): Partial<Record<EstablishmentDraftField, FieldIssue>> {
  const found: ReadonlyArray<readonly [EstablishmentDraftField, FieldIssue | null]> = [
    ['code', codeIssue(draft, rules)],
    ['kindCode', draft.kindCode === '' ? { kind: 'required' } : null],
    ['name', checkText(draft.name, { required: true, max: ESTABLISHMENT_LIMITS.name })],
    ['taxEstablishmentCode', taxCodeIssue(draft.taxEstablishmentCode)],
    ...(draft.usesLocation ? locationIssues(draft) : addressIssues(draft, rules)),
  ];
  return Object.fromEntries(found.filter(([, issue]) => issue !== null));
}

function locationIssues({ locationId }: EstablishmentDraft): ReadonlyArray<readonly [EstablishmentDraftField, FieldIssue | null]> {
  return [['locationId', locationId === '' ? { kind: 'required' } : null]];
}

function addressIssues(draft: EstablishmentDraft, rules: EstablishmentRules): ReadonlyArray<readonly [EstablishmentDraftField, FieldIssue | null]> {
  return [
    ['line1', checkText(draft.line1, { required: true, max: ESTABLISHMENT_LIMITS.line1 })],
    ['line2', optional(draft.line2, ESTABLISHMENT_LIMITS.line2)],
    ['geoPlaceId', placeIssue(draft, rules)],
    ['city', formatIssue(draft, rules, 'city')],
    ['region', formatIssue(draft, rules, 'region')],
    ['postalCode', formatIssue(draft, rules, 'postalCode')],
    ['countryCode', countryIssue(normalizeCountry(draft.countryCode))],
    ['reference', optional(draft.reference, ESTABLISHMENT_LIMITS.reference)],
  ];
}

export function normalizeCountry(value: string): string {
  return value.trim().toUpperCase();
}

const orNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());

/** Lo que no depende de dónde está. */
function commonInput(draft: EstablishmentDraft, savedPurposes: readonly EstablishmentPurpose[]): Omit<LocatedEstablishmentInput, 'locationId'> {
  return {
    kindCode: draft.kindCode,
    name: draft.name.trim(),
    taxEstablishmentCode: orNull(draft.taxEstablishmentCode),
    isPrincipal: draft.isPrincipal,
    ...(purposesKey(draft.purposes) === purposesKey(savedPurposes) ? {} : { purposes: draft.purposes }),
  };
}

/** Cuerpo de P-18 y P-19 con un sitio registrado: sin dirección, que es la de él. */
export function toLocatedEstablishmentInput(draft: EstablishmentDraft, savedPurposes: readonly EstablishmentPurpose[] = []): LocatedEstablishmentInput {
  return { ...commonInput(draft, savedPurposes), locationId: draft.locationId };
}

/**
 * Cuerpo de P-19 (y base de P-18). `savedPurposes`: los guardados. Solo viajan si cambian: un servidor anterior a
 * 0.33.0 no los admite, y omitidos no cambian.
 */
export function toEstablishmentInput(draft: EstablishmentDraft, savedPurposes: readonly EstablishmentPurpose[] = []): EstablishmentInput {
  const country = normalizeCountry(draft.countryCode);
  const linked = draft.geoPlaceId !== '';
  // Con lugar, los textos los deriva el servidor; sin él, la ciudad y la región son texto libre (O8) y el ubigeo y la provincia, los de la sede anterior; los nombres anteriores no viajan (0.34.0).
  const texts = linked ? NO_PREVIOUS_TEXT : { ubigeo: draft.previousText.ubigeo, province: draft.previousText.province, department: null, district: null, localityText: orNull(draft.city), administrativeAreaText: orNull(draft.region) };
  return {
    ...commonInput(draft, savedPurposes),
    address: {
      line1: draft.line1.trim(),
      line2: orNull(draft.line2),
      geoPlaceId: linked ? draft.geoPlaceId : null,
      ...texts,
      postalCode: orNull(draft.postalCode),
      countryCode: country,
      reference: orNull(draft.reference),
    },
  };
}

/** Cuerpo de P-18: el código viaja normalizado, como lo guarda el servidor. */
export function toOpenEstablishmentRequest(draft: EstablishmentDraft): OpenEstablishmentRequest {
  return { ...toEstablishmentInput(draft), code: normalizeCode(draft.code) };
}
