import {
  IMPORT_FORMATS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_DECISIONS,
  type DiffApplyStatus,
  type DiffDecision,
  type DiffDecisionsRequest,
  type DiffFields,
  type DiffKind,
  type ImportAccepted,
  type ImportBatch,
  type ImportBatchPage,
  type ImportCounts,
  type ImportDiff,
  type ImportDiffPage,
  type ImportDiffQuery,
  type ImportFormat,
  type ImportQuery,
  type ImportStatus,
  type ReasonRequest,
  type RequiredReasonRequest,
  type TradeFunction,
  type UneceStatus,
  type UploadImportRequest,
  type WriteResult,
} from '@mdm/contracts';
import { addDays } from './clock.ts';
import { checkReason, requireDate, requireText, type MockContext } from './context.ts';
import { checkLimit, cursorPage } from './cursor-page.ts';
import { conflict, filterRequired, invalid, notFound, payloadTooLarge, preconditionFailed, unprocessable, unsupportedMediaType } from './errors.ts';
import type { GeoPlaceRecord } from './geo-store.ts';
import type { MdmMockStore } from './store.ts';

/*
 * Importaciones del simulador (API-MDM-003 §3.8, IM-01 a IM-07). El simulador no lee el archivo: toda subida de UNECE
 * se interpreta como la publicación de ejemplo `UNECE_PUBLICATION`, y las diferencias se calculan contra los puertos del
 * almacén en ese momento, con las reglas del contrato: exigen decisión las bajas y los cambios de nombre oficial o de
 * código, y un puerto `Manual` nunca se propone como baja (0.6.1). El trabajo «en segundo plano» avanza en la lectura
 * siguiente, para que la pantalla vea «Procesando» y luego «Listo para revisar».
 */

interface PublicationEntry {
  readonly unLocode: string;
  readonly name: string;
  readonly functions: readonly TradeFunction[];
  /** Nulo si se publica sin estado. */
  readonly uneceStatus: UneceStatus | null;
  /** Ubigeo INEI del distrito que lo contiene, para el alta. */
  readonly ubigeo: string;
}

/**
 * Publicación de ejemplo (no es la de UNECE): sobre la semilla produce un cambio de nombre por decidir (Paita → Paíta),
 * uno de funciones sin decisión (Matarani), una reactivación por decidir (Salaverry), un manual que UNECE ya publica
 * (Chancay), tres altas (Talara sin verificar y Chimbote sin estado, que no sirven en documentos) y una baja propuesta como desactivación (Desaguadero no figura).
 */
export const UNECE_PUBLICATION: readonly PublicationEntry[] = [
  { unLocode: 'PECLL', name: 'Puerto del Callao', functions: ['SEAPORT'], uneceStatus: 'AA', ubigeo: '07' },
  { unLocode: 'PEPAI', name: 'Paíta', functions: ['SEAPORT', 'ROAD'], uneceStatus: 'AI', ubigeo: '200501' },
  { unLocode: 'PEMRI', name: 'Matarani', functions: ['SEAPORT', 'ROAD'], uneceStatus: 'RL', ubigeo: '040704' },
  { unLocode: 'PEILQ', name: 'Ilo', functions: ['SEAPORT', 'ROAD', 'AIRPORT'], uneceStatus: 'AI', ubigeo: '180301' },
  { unLocode: 'PEAQP', name: 'Arequipa', functions: ['AIRPORT', 'ROAD', 'RAIL'], uneceStatus: 'AI', ubigeo: '040101' },
  { unLocode: 'PESVY', name: 'Salaverry', functions: ['SEAPORT'], uneceStatus: 'AI', ubigeo: '130109' },
  { unLocode: 'PECHY', name: 'Chancay', functions: ['SEAPORT', 'MULTIMODAL'], uneceStatus: 'AI', ubigeo: '150605' },
  { unLocode: 'PEPIO', name: 'Pisco', functions: ['SEAPORT'], uneceStatus: 'AI', ubigeo: '110501' },
  { unLocode: 'PETYL', name: 'Talara', functions: ['SEAPORT', 'AIRPORT'], uneceStatus: 'QQ', ubigeo: '200701' },
  { unLocode: 'PECHM', name: 'Chimbote', functions: ['SEAPORT'], uneceStatus: null, ubigeo: '021801' },
];

export interface ImportDiffRecord {
  readonly id: string;
  readonly lineNumber: number;
  readonly kind: DiffKind;
  readonly targetPlaceId: string | null;
  readonly codeValue: string;
  readonly before: DiffFields | null;
  readonly after: DiffFields | null;
  readonly requiresDecision: boolean;
  decision: DiffDecision | null;
  decidedBy: string | null;
  applyStatus: DiffApplyStatus;
  applyError: string | null;
  /** Versión del lugar cuando se calculó la diferencia: si cambia, aprobar es `409` `geo.import.stale`. */
  readonly baselineVersion: number | null;
  /** Lo que aplica un alta. */
  readonly entry: PublicationEntry | null;
}

export interface ImportBatchRecord {
  readonly id: string;
  readonly sourceCode: string;
  readonly sourceVersion: string;
  readonly dataCutoffDate: string;
  readonly format: ImportFormat;
  readonly countryCode: string | null;
  readonly fileName: string;
  readonly fileSha256: string;
  readonly fileSizeBytes: number;
  status: ImportStatus;
  diffs: ImportDiffRecord[];
  readonly uploadedAt: string;
  readonly uploadedBy: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionReason: string | null;
  version: number;
  /** Lecturas que faltan para que avance el trabajo en segundo plano. */
  pendingReads: number;
  /** Simula un archivo ilegible: el proceso termina en `Failed`. */
  readonly unreadable: boolean;
}

/** Huella determinista de 64 hexadecimales (el simulador no calcula SHA-256 del contenido). */
function fingerprint(text: string): string {
  let output = '';
  for (let round = 0; output.length < 64; round += 1) {
    let hash = 0x811c9dc5 ^ round;
    for (const char of text) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193) >>> 0;
    output += hash.toString(16).padStart(8, '0');
  }
  return output.slice(0, 64);
}

function unLocodeOf(place: GeoPlaceRecord): string | null {
  return place.tradeLocation?.unLocode ?? null;
}

function portsByCode(store: MdmMockStore, countryCode: string | null): ReadonlyMap<string, GeoPlaceRecord> {
  const ports = [...store.geoPlaces.values()].filter((place) => unLocodeOf(place) !== null && place.status !== 'Historical' && (countryCode === null || place.countryCode === countryCode));
  return new Map(ports.map((place) => [unLocodeOf(place) ?? '', place] as const));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

type FieldMap = Record<string, DiffFields[string]>;

interface Comparison {
  readonly field: string;
  readonly current: DiffFields[string];
  readonly published: DiffFields[string];
  readonly differs: boolean;
}

/** Los campos que difieren entre el puerto vigente y la entrada publicada. */
function changedFields(place: GeoPlaceRecord, entry: PublicationEntry): { readonly before: FieldMap; readonly after: FieldMap } {
  const trade = place.tradeLocation;
  const functions = trade?.functions ?? [];
  const uneceStatus = trade?.uneceStatus ?? null;
  const comparisons: readonly Comparison[] = [
    { field: 'officialName', current: place.officialName, published: entry.name, differs: place.officialName !== entry.name },
    { field: 'functions', current: [...functions], published: [...entry.functions], differs: !sameList(functions, entry.functions) },
    { field: 'uneceStatus', current: uneceStatus, published: entry.uneceStatus, differs: uneceStatus !== entry.uneceStatus },
    { field: 'status', current: place.status, published: 'Active', differs: place.status !== 'Active' },
    { field: 'origin', current: 'Manual', published: 'Unece', differs: trade?.origin === 'Manual' },
  ];
  const changed = comparisons.filter((item) => item.differs);
  return {
    before: Object.fromEntries(changed.map((item) => [item.field, item.current])),
    after: Object.fromEntries(changed.map((item) => [item.field, item.published])),
  };
}

/** Exigen decisión las bajas y los cambios de nombre oficial o de código; también un manual que UNECE publica y una reactivación. */
function needsDecision(before: Readonly<Record<string, unknown>>): boolean {
  return 'officialName' in before || 'origin' in before || 'status' in before;
}

type DiffFieldsInput = Omit<ImportDiffRecord, 'id' | 'decision' | 'decidedBy' | 'applyStatus' | 'applyError'>;

/**
 * Diferencias de la publicación frente a los puertos del almacén (§3.8). `nextId` da el identificador de cada una: el
 * del almacén al subir y uno fijo en la semilla, para no desplazar los identificadores que asigna el «servidor».
 */
export function computeDiffs(store: MdmMockStore, countryCode: string | null, nextId: () => string = () => store.newId()): ImportDiffRecord[] {
  const diffRecord = (_store: MdmMockStore, fields: DiffFieldsInput): ImportDiffRecord => ({ ...fields, id: nextId(), decision: null, decidedBy: null, applyStatus: 'Pending', applyError: null });
  const isUnderInactive = (place: GeoPlaceRecord): boolean => place.status !== 'Active' && (store.geoPlaces.get(place.parentId ?? '')?.status ?? 'Active') !== 'Active';
  const current = portsByCode(store, countryCode);
  const published = new Set(UNECE_PUBLICATION.map((entry) => entry.unLocode));
  const diffs: ImportDiffRecord[] = [];
  UNECE_PUBLICATION.forEach((entry, index) => {
    if (countryCode !== null && !entry.unLocode.startsWith(countryCode)) return;
    const place = current.get(entry.unLocode);
    const lineNumber = index + 2;
    if (place === undefined) {
      diffs.push(diffRecord(store, { lineNumber, kind: 'Added', targetPlaceId: null, codeValue: entry.unLocode, before: null, after: { officialName: entry.name, countryCode: entry.unLocode.slice(0, 2), functions: [...entry.functions], uneceStatus: entry.uneceStatus, uneceStatusDate: '2025-06-30', origin: 'Unece', status: 'Active' }, requiresDecision: false, baselineVersion: null, entry }));
      return;
    }
    if (isUnderInactive(place)) {
      // Cargarlo lo reactivaría bajo un lugar desactivado: se anota y no se propone (G-797).
      const error = diffRecord(store, { lineNumber, kind: 'Error', targetPlaceId: null, codeValue: entry.unLocode, before: null, after: null, requiresDecision: false, baselineVersion: null, entry: null });
      diffs.push({ ...error, applyStatus: 'Skipped', applyError: INACTIVE_PARENT });
      return;
    }
    const { before, after } = changedFields(place, entry);
    if (Object.keys(before).length === 0) return;
    diffs.push(diffRecord(store, { lineNumber, kind: 'Changed', targetPlaceId: place.id, codeValue: entry.unLocode, before, after, requiresDecision: needsDecision(before), baselineVersion: place.version, entry }));
  });
  for (const [code, place] of current) {
    // Un puerto `Manual` que no figura en UNECE no se propone como baja (0.6.1); uno ya inactivo, tampoco.
    if (published.has(code) || place.tradeLocation?.origin === 'Manual' || place.status !== 'Active') continue;
    // Una baja no tiene línea en el archivo (0.6.2): `lineNumber` = 0.
    diffs.push(diffRecord(store, { lineNumber: 0, kind: 'Removed', targetPlaceId: place.id, codeValue: code, before: { status: 'Active' }, after: { status: 'Inactive' }, requiresDecision: true, baselineVersion: place.version, entry: null }));
  }
  return diffs;
}

/** Por qué no se reactiva un lugar que cuelga de otro desactivado: el texto del servidor. */
const INACTIVE_PARENT = 'El país o la división de este lugar está desactivado en MDM.';

/** El motivo que publica el lote `Failed` (0.6.2): el simulador solo falla por un archivo sin filas legibles. */
const UNREADABLE_REASON = 'El archivo no tiene filas legibles con las columnas del CSV de UNECE.';

function countsOf(batch: ImportBatchRecord): ImportCounts {
  const of = (kind: DiffKind): number => batch.diffs.filter((diff) => diff.kind === kind).length;
  return {
    added: of('Added'),
    changed: of('Changed'),
    removed: of('Removed'),
    successionProposed: of('SuccessionProposed'),
    errors: of('Error'),
    pendingDecisions: batch.diffs.filter((diff) => diff.requiresDecision && diff.decision === null).length,
    applied: batch.diffs.filter((diff) => diff.applyStatus === 'Applied').length,
    failed: batch.diffs.filter((diff) => diff.applyStatus === 'Failed').length,
  };
}

function toBatch(batch: ImportBatchRecord): ImportBatch {
  return {
    id: batch.id,
    sourceCode: batch.sourceCode,
    sourceVersion: batch.sourceVersion,
    dataCutoffDate: batch.dataCutoffDate,
    format: batch.format,
    countryCode: batch.countryCode,
    fileName: batch.fileName,
    fileSha256: batch.fileSha256,
    fileSizeBytes: batch.fileSizeBytes,
    status: batch.status,
    counts: countsOf(batch),
    uploadedAt: batch.uploadedAt,
    uploadedBy: batch.uploadedBy,
    decidedAt: batch.decidedAt,
    decidedBy: batch.decidedBy,
    decisionReason: batch.decisionReason,
    failureReason: batch.status === 'Failed' ? UNREADABLE_REASON : null,
    version: batch.version,
  };
}

function toDiff(diff: ImportDiffRecord): ImportDiff {
  return {
    id: diff.id,
    lineNumber: diff.lineNumber,
    kind: diff.kind,
    targetPlaceId: diff.targetPlaceId,
    schemeCode: 'UN-LOCODE',
    codeValue: diff.codeValue,
    before: diff.before === null ? null : { ...diff.before },
    after: diff.after === null ? null : { ...diff.after },
    requiresDecision: diff.requiresDecision,
    decision: diff.decision,
    decidedBy: diff.decidedBy,
    applyStatus: diff.applyStatus,
    applyError: diff.applyError,
  };
}

/** El trabajo en segundo plano: el análisis del archivo y la aplicación al canónico terminan tras una lectura. */
function advance(store: MdmMockStore, batch: ImportBatchRecord): void {
  if (batch.status !== 'Received' && batch.status !== 'Parsing' && batch.status !== 'Applying') return;
  if (batch.pendingReads > 0) {
    batch.pendingReads -= 1;
    return;
  }
  if (batch.status === 'Applying') {
    batch.status = batch.diffs.some((diff) => diff.applyStatus === 'Failed') ? 'AppliedWithErrors' : 'Applied';
  } else if (batch.unreadable) {
    batch.status = 'Failed';
  } else {
    batch.diffs = computeDiffs(store, batch.countryCode);
    batch.status = 'ReadyForReview';
  }
  batch.version += 1;
}

function findBatch(store: MdmMockStore, importId: string): ImportBatchRecord {
  return store.geoImports.get(importId) ?? notFound();
}

/** IM-01: exige `sourceCode` o `status` (0.6.2); por cursor, del más reciente al más antiguo `(uploadedAt, id)`. */
export function listImports(context: MockContext, query: ImportQuery): ImportBatchPage {
  checkLimit(query.limit);
  if (query.status === null && query.sourceCode === null) filterRequired(['sourceCode', 'status']);
  for (const batch of context.store.geoImports.values()) advance(context.store, batch);
  const items = [...context.store.geoImports.values()]
    .filter((batch) => query.status === null || batch.status === query.status)
    .filter((batch) => query.sourceCode === null || batch.sourceCode === query.sourceCode)
    .toSorted((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || b.id.localeCompare(a.id))
    .map(toBatch);
  return cursorPage(items, query, { ...query, limit: null, cursor: null });
}

export function getImport(context: MockContext, importId: string): ImportBatch {
  const batch = findBatch(context.store, importId);
  advance(context.store, batch);
  return toBatch(batch);
}

/** IM-04: por cursor `(lineNumber, id)`. */
export function listImportDiffs(context: MockContext, importId: string, query: ImportDiffQuery): ImportDiffPage {
  checkLimit(query.limit);
  const batch = findBatch(context.store, importId);
  const items = batch.diffs
    .filter((diff) => query.kind === null || diff.kind === query.kind)
    .filter((diff) => query.requiresDecision === null || diff.requiresDecision === query.requiresDecision)
    .filter((diff) => query.decision === null || diff.decision === query.decision)
    .filter((diff) => query.applyStatus === null || diff.applyStatus === query.applyStatus)
    .toSorted((a, b) => a.lineNumber - b.lineNumber || a.id.localeCompare(b.id))
    .map(toDiff);
  return cursorPage(items, query, { importId, ...query, limit: null, cursor: null });
}

const ACCEPTED_EXTENSIONS = /\.(csv|txt|zip)$/i;
/** El formato de cada fuente (G-627, propuesta): la de UNECE es la única con pantalla. */
const FORMAT_OF_SOURCE: Readonly<Record<string, ImportFormat>> = { UNECE: 'UNLOCODE_CSV', ISO: 'ISO3166_CSV', INEI: 'UBIGEO_INEI_CSV', RENIEC: 'UBIGEO_RENIEC_CSV', SUNAT: 'UBIGEO_SUNAT_CSV', SERPOST: 'POSTAL_CSV' };

/** IM-02: `413` y `415` de transporte, `400` de forma, `422` de catálogo y `409` del archivo repetido. */
export function uploadImport(context: MockContext, request: UploadImportRequest): ImportAccepted {
  const { file, metadata } = request;
  if (file.size > IMPORT_MAX_BYTES) payloadTooLarge();
  if (!ACCEPTED_EXTENSIONS.test(file.name)) unsupportedMediaType();
  if (file.size === 0) invalid('file', 'validation.file_required');
  const sourceCode = requireText('metadata.sourceCode', metadata.sourceCode, 20, 'source_code');
  const sourceVersion = requireText('metadata.sourceVersion', metadata.sourceVersion, 50, 'source_version');
  const dataCutoffDate = requireDate('metadata.dataCutoffDate', metadata.dataCutoffDate, '');
  if (!IMPORT_FORMATS.includes(metadata.format)) invalid('metadata.format', 'validation.format_invalid');
  if (!context.store.sources.has(sourceCode)) unprocessable('geo.source.unknown');
  if (FORMAT_OF_SOURCE[sourceCode] !== metadata.format) unprocessable('geo.import.file_unsupported');
  const sha = fingerprint(`${file.name}:${String(file.size)}`);
  // El servidor admite otra vez un archivo ya aplicado si puede cargar algo que dejó fuera o que falló al aplicarse (D-126, D-131). Aquí ninguna diferencia falla al aplicarse, no se mira si un país o una división se reactivó y la web no acota por país: siempre se repite.
  if ([...context.store.geoImports.values()].some((batch) => batch.sourceCode === sourceCode && batch.fileSha256 === sha && batch.status !== 'Rejected')) conflict('geo.import.duplicate_file');
  const id = context.store.newId();
  context.store.geoImports.set(id, {
    id,
    sourceCode,
    sourceVersion,
    dataCutoffDate,
    format: metadata.format,
    countryCode: metadata.countryCode,
    fileName: file.name,
    fileSha256: sha,
    fileSizeBytes: file.size,
    status: 'Received',
    diffs: [],
    uploadedAt: context.clock.now(),
    uploadedBy: context.actor,
    decidedAt: null,
    decidedBy: null,
    decisionReason: null,
    version: 1,
    pendingReads: 1,
    unreadable: /ilegible/i.test(file.name),
  });
  return { id, status: 'Received', version: 1 };
}

const DECIDED: readonly ImportStatus[] = ['Approved', 'Applying', 'Applied', 'AppliedWithErrors', 'Rejected'];

/** Lote de la ruta con su versión (`404` → `412`) y en revisión (`409`). */
function reviewable(context: MockContext, importId: string, ifMatch: number): ImportBatchRecord {
  const batch = findBatch(context.store, importId);
  if (batch.version !== ifMatch) preconditionFailed();
  return batch;
}

/** Ciclo del lote: solo `ReadyForReview` admite decisiones. */
function assertCycle(batch: ImportBatchRecord): void {
  if (DECIDED.includes(batch.status)) conflict('geo.import.already_decided');
  if (batch.status !== 'ReadyForReview') conflict('geo.import.not_ready');
}

/** Ciclo y separación de funciones (G-629): quien subió el lote no lo aprueba ni lo rechaza (`409` `same_actor`). */
function assertDecidable(context: MockContext, batch: ImportBatchRecord): void {
  assertCycle(batch);
  if (batch.uploadedBy === context.actor) conflict('geo.import.same_actor');
}

/** IM-05: decide en bloque; cada `diffId` debe ser de este lote (`422`). */
export function decideImportDiffs(context: MockContext, importId: string, request: DiffDecisionsRequest, ifMatch: number): WriteResult {
  if (request.decisions.length === 0 || request.decisions.length > IMPORT_MAX_DECISIONS) invalid('decisions', 'validation.decisions_count_invalid');
  const batch = reviewable(context, importId, ifMatch);
  const targets = request.decisions.map((item) => ({ diff: batch.diffs.find((diff) => diff.id === item.diffId), decision: item.decision }));
  if (targets.some((item) => item.diff === undefined)) unprocessable('geo.import.diff_not_found');
  assertCycle(batch);
  for (const { diff, decision } of targets) {
    if (diff === undefined) continue;
    diff.decision = decision;
    diff.decidedBy = context.actor;
  }
  batch.version += 1;
  return { version: batch.version };
}

function deactivate(context: MockContext, place: GeoPlaceRecord): void {
  const today = context.clock.today();
  const current = place.statusHistory.at(-1);
  if (current?.validTo === null) current.validTo = addDays(today, -1);
  place.status = 'Inactive';
  place.statusHistory.push({ status: 'Inactive', validFrom: today, validTo: null });
}

function reactivate(context: MockContext, place: GeoPlaceRecord): void {
  const today = context.clock.today();
  const current = place.statusHistory.at(-1);
  if (current?.validTo === null) current.validTo = addDays(today, -1);
  place.status = 'Active';
  place.statusHistory.push({ status: 'Active', validFrom: today, validTo: null });
}

function addPort(context: MockContext, batch: ImportBatchRecord, entry: PublicationEntry): void {
  const parent = [...context.store.geoPlaces.values()].find((place) => place.canonicalCode?.schemeCode === 'UBIGEO-INEI' && place.canonicalCode.value === entry.ubigeo);
  const country = context.store.geoCountries.get(entry.unLocode.slice(0, 2));
  const parentId = parent?.id ?? country?.placeId;
  if (parentId === undefined) throw new Error(`Sin padre para ${entry.unLocode}`);
  const today = context.clock.today();
  const source = { code: batch.sourceCode, version: batch.sourceVersion };
  const license = { redistribution: 'InternalOnly' as const, attributionText: null };
  const id = context.store.newId();
  context.store.geoPlaces.set(id, {
    id,
    type: 'TradeLocation',
    status: 'Active',
    statusHistory: [{ status: 'Active', validFrom: today, validTo: null }],
    countryCode: entry.unLocode.slice(0, 2),
    level: null,
    levelLabel: null,
    officialName: entry.name,
    canonicalCode: { schemeCode: 'UN-LOCODE', value: entry.unLocode },
    parentId,
    validFrom: today,
    validTo: null,
    version: 1,
    names: [{ nameId: context.store.newId(), name: entry.name, languageCode: 'es', kind: 'Official', isPreferred: true, validFrom: today, validTo: null, isCurrent: true, source, license }],
    codes: [{ codeId: context.store.newId(), schemeCode: 'UN-LOCODE', value: entry.unLocode, authority: 'United Nations Economic Commission for Europe', isCanonical: true, validFrom: today, validTo: null, isCurrent: true, source, license }],
    geoReference: null,
    tradeLocation: { unLocode: entry.unLocode, siteCode: null, siteKind: null, functions: [...entry.functions], uneceStatus: entry.uneceStatus, uneceStatusDate: batch.dataCutoffDate, iataCode: null, usableInTradeDocuments: false, siteCount: 0, origin: 'Unece' },
    license,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
  });
}

function applyChange(context: MockContext, batch: ImportBatchRecord, place: GeoPlaceRecord, entry: PublicationEntry): void {
  if (place.officialName !== entry.name) {
    place.names.forEach((name, index) => {
      if (name.kind === 'Official' && name.validTo === null) place.names[index] = { ...name, name: entry.name };
    });
    place.officialName = entry.name;
  }
  if (place.status !== 'Active') reactivate(context, place);
  if (place.tradeLocation !== null) {
    place.tradeLocation = { ...place.tradeLocation, functions: [...entry.functions], uneceStatus: entry.uneceStatus, uneceStatusDate: batch.dataCutoffDate, origin: 'Unece' };
  }
}

function applyToPlace(context: MockContext, batch: ImportBatchRecord, diff: ImportDiffRecord, place: GeoPlaceRecord): void {
  if (diff.kind === 'Changed' && diff.entry !== null) applyChange(context, batch, place, diff.entry);
  if (diff.kind === 'Removed') deactivate(context, place);
  place.version += 1;
  place.updatedAt = context.clock.now();
  place.updatedBy = context.actor;
}

function applyDiff(context: MockContext, batch: ImportBatchRecord, diff: ImportDiffRecord): void {
  if (diff.decision === 'Exclude' || diff.kind === 'Error') {
    diff.applyStatus = 'Skipped';
    return;
  }
  const place = diff.targetPlaceId === null ? undefined : context.store.geoPlaces.get(diff.targetPlaceId);
  if (diff.kind === 'Added' && diff.entry !== null) addPort(context, batch, diff.entry);
  if (place !== undefined) applyToPlace(context, batch, diff, place);
  diff.applyStatus = 'Applied';
}

/** IM-06: sin pendientes (`not_reviewed`) y con el canónico como estaba (`stale`); la aplicación sigue «en segundo plano». */
export function approveImport(context: MockContext, importId: string, request: ReasonRequest, ifMatch: number): ImportAccepted {
  checkReason(request.reason);
  const batch = reviewable(context, importId, ifMatch);
  assertDecidable(context, batch);
  if (batch.diffs.some((diff) => diff.requiresDecision && diff.decision === null)) conflict('geo.import.not_reviewed');
  const stale = batch.diffs.some((diff) => diff.targetPlaceId !== null && context.store.geoPlaces.get(diff.targetPlaceId)?.version !== diff.baselineVersion);
  if (stale) conflict('geo.import.stale');
  for (const diff of batch.diffs) applyDiff(context, batch, diff);
  batch.status = 'Applying';
  batch.pendingReads = 0;
  batch.decidedAt = context.clock.now();
  batch.decidedBy = context.actor;
  batch.decisionReason = request.reason?.trim() === '' ? null : (request.reason?.trim() ?? null);
  batch.version += 1;
  return { id: batch.id, status: batch.status, version: batch.version };
}

/** IM-07: motivo obligatorio; terminal y nada llega al canónico. */
export function rejectImport(context: MockContext, importId: string, request: RequiredReasonRequest, ifMatch: number): WriteResult {
  const reason = requireText('reason', request.reason, 500, 'reason');
  const batch = reviewable(context, importId, ifMatch);
  assertDecidable(context, batch);
  batch.status = 'Rejected';
  batch.decidedAt = context.clock.now();
  batch.decidedBy = context.actor;
  batch.decisionReason = reason;
  batch.version += 1;
  return { version: batch.version };
}

/** Identificadores fijos de las diferencias sembradas. */
function seedIds(): () => string {
  let sequence = 0;
  return () => {
    sequence += 1;
    return `d1ff0000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
  };
}

/**
 * Lotes de ejemplo: «UN/LOCODE 2025-1» listo para revisar, con sus diferencias calculadas sobre la semilla, y
 * «UN/LOCODE 2024-2», aplicado.
 */
export function seedImports(store: MdmMockStore): void {
  const ready: ImportBatchRecord = {
    id: '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    sourceCode: 'UNECE',
    sourceVersion: 'UN/LOCODE 2025-1',
    dataCutoffDate: '2025-06-30',
    format: 'UNLOCODE_CSV',
    // Acotado al Perú: los puertos de ejemplo del exterior no vienen en el lote y no deben salir como bajas.
    countryCode: 'PE',
    fileName: 'loc251csv.zip',
    fileSha256: fingerprint('loc251csv.zip:4512337'),
    fileSizeBytes: 4_512_337,
    status: 'ReadyForReview',
    diffs: computeDiffs(store, 'PE', seedIds()),
    uploadedAt: '2026-11-02T14:30:00.000+00:00',
    uploadedBy: 'rosa.medina',
    decidedAt: null,
    decidedBy: null,
    decisionReason: null,
    version: 1,
    pendingReads: 0,
    unreadable: false,
  };
  const applied: ImportBatchRecord = {
    ...ready,
    id: '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6c',
    sourceVersion: 'UN/LOCODE 2024-2',
    dataCutoffDate: '2024-12-31',
    fileName: 'loc242csv.zip',
    fileSha256: fingerprint('loc242csv.zip:4398102'),
    fileSizeBytes: 4_398_102,
    status: 'Applied',
    diffs: [],
    uploadedAt: '2026-05-10T15:00:00.000+00:00',
    decidedAt: '2026-05-11T16:00:00.000+00:00',
    decidedBy: 'carmen.rios',
    version: 4,
  };
  store.geoImports.set(applied.id, applied);
  store.geoImports.set(ready.id, ready);
}
