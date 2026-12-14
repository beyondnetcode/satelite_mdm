import { hasProblemCode, normalizeGeoCode, type CodeScheme, type PlaceSummary, type RegisterPlaceRequest, type TerritorialSchema } from '@mdm/contracts';
import type { useSnackbar } from '@suite/ui';
import { useQuery, type useQueryClient } from '@tanstack/react-query';
import type { Dispatch, SetStateAction } from 'react';
import type { useNavigate } from 'react-router';
import type { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import type { useMdmSession } from '../../../application/session-context.ts';
import { describeSchemePattern } from '../../common/field-messages.ts';
import type { SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { logProblem } from '../../common/problem-text.ts';
import { serverFieldIssue } from '../../common/server-fields.ts';
import { placePath } from '../../mdm-roots.ts';

/*
 * Reglas del alta de un lugar (PL-03): el borrador, su validación, el lugar superior, la escalera y el esquema del código, el pedido
 * y su guardado. Sin presentación (G-1867).
 */

export interface Draft {
  readonly type: RegisterPlaceRequest['type'];
  readonly parentId: string;
  readonly officialName: string;
  readonly code: string;
}

export type Field = keyof Draft;
export type FieldErrors = Partial<Record<Field, string>>;

interface PlaceSetup {
  readonly type: RegisterPlaceRequest['type'];
  readonly parent: PlaceSummary;
  readonly level: TerritorialSchema['levels'][number] | null;
  readonly scheme: CodeScheme | null;
  readonly sourceCode: string;
}

/** Ayuda del código oficial, en palabras y desde el patrón del esquema (no se muestra la expresión regular). */
function describePlaceCodeFormat(pattern: string): string {
  const description = describeSchemePattern(pattern);
  return description === null ? 'Escribe el código con el formato que define el esquema.' : `Formato: ${description}.`;
}

function findScheme(schemes: readonly CodeScheme[] | undefined, level: TerritorialSchema['levels'][number] | undefined) {
  return schemes?.find((item) => item.code === level?.canonicalSchemeCode);
}

/** Un lugar nuevo, división o localidad, cuelga del país o de una división vigente (una localidad no cuelga de otra, D-1044). */
export function isEligibleParent(place: PlaceSummary): boolean {
  return place.status === 'Active' && (place.type === 'Country' || place.type === 'AdministrativeDivision');
}

function nextLevel(schema: TerritorialSchema | undefined, parent: PlaceSummary | undefined) {
  if (schema === undefined || parent === undefined) return undefined;
  const order = (parent.level ?? 0) + 1;
  return schema.levels.find((level) => level.order === order);
}

function placeSetup(
  input: {
    readonly type: RegisterPlaceRequest['type'];
    readonly parent: PlaceSummary | undefined;
    readonly level: TerritorialSchema['levels'][number] | undefined;
    readonly scheme: CodeScheme | undefined;
    readonly sourceCode: string;
  },
): PlaceSetup | undefined {
  const { type, parent, level, scheme, sourceCode } = input;
  if (parent === undefined) return undefined;
  if (type === 'Locality') return { type, parent, level: null, scheme: null, sourceCode };
  if (level === undefined || scheme === undefined) return undefined;
  return { type, parent, level, scheme, sourceCode };
}

function resourcesReady(
  setup: PlaceSetup | undefined,
  statuses: readonly boolean[],
): boolean {
  return setup !== undefined && statuses.every(Boolean);
}

export function hasChanges(draft: Draft): boolean {
  return draft.type !== 'AdministrativeDivision' ||
    draft.parentId.length > 0 ||
    draft.officialName.length > 0 ||
    draft.code.length > 0;
}

function levelText(parent: PlaceSummary | undefined, level: TerritorialSchema['levels'][number] | undefined, schemaFailed: boolean): string {
  if (level !== undefined) return level.localLabel;
  if (parent === undefined) return '';
  return schemaFailed ? 'No disponible' : 'Nivel no disponible';
}

export function levelHint(parent: PlaceSummary | undefined, level: TerritorialSchema['levels'][number] | undefined): string | undefined {
  return level === undefined && parent !== undefined
    ? 'El lugar no tiene un nivel siguiente disponible en la escalera declarada.'
    : undefined;
}

export function clearFieldError(errors: FieldErrors, field: Field): FieldErrors {
  return {
    ...(field !== 'parentId' && errors.parentId !== undefined ? { parentId: errors.parentId } : {}),
    ...(field !== 'officialName' && errors.officialName !== undefined ? { officialName: errors.officialName } : {}),
    ...(field !== 'code' && errors.code !== undefined ? { code: errors.code } : {}),
  };
}

export function parentOptions(parents: readonly PlaceSummary[]) {
  return parents.map((place) => ({
    id: place.id,
    name: `${place.displayPath} · ${place.canonicalCode?.value ?? place.countryCode}`,
  }));
}

function validateName(name: string): string | undefined {
  return name.trim().length < 2 || name.trim().length > 200
    ? 'El nombre admite de 2 a 200 caracteres.'
    : undefined;
}

function validateCode(draft: Draft, setup: PlaceSetup | undefined): string | undefined {
  if (draft.type !== 'AdministrativeDivision') return undefined;
  if (setup?.scheme === null || setup?.scheme === undefined) return 'Escribe el código oficial.';
  if (draft.code.trim().length === 0) return 'Escribe el código oficial.';
  return draft.code.trim().length > setup.scheme.maxLength
    ? `El código admite hasta ${setup.scheme.maxLength} caracteres.`
    : undefined;
}

function validateDraft(draft: Draft, setup: PlaceSetup | undefined): FieldErrors {
  const errors: FieldErrors = {};
  const nameError = validateName(draft.officialName);
  const codeError = validateCode(draft, setup);
  if (nameError !== undefined) errors.officialName = nameError;
  if (codeError !== undefined) errors.code = codeError;
  if (draft.parentId.length === 0) errors.parentId = 'Elige un lugar superior vigente.';
  return errors;
}

export function fieldSummary(errors: FieldErrors, idOf: (field: Field) => string) {
  return (Object.keys(errors) as Field[]).flatMap((field) =>
    errors[field] === undefined ? [] : [{ fieldId: idOf(field), message: errors[field] ?? '' }],
  );
}

function placeRequest(draft: Draft, setup: PlaceSetup): RegisterPlaceRequest {
  return {
    type: setup.type,
    parentId: setup.parent.id,
    canonicalCode: setup.scheme === null ? null : { schemeCode: setup.scheme.code, value: normalizeGeoCode(draft.code) },
    officialName: draft.officialName.trim(),
    languageCode: 'es',
    validFrom: null,
    sourceCode: setup.sourceCode,
    sourceVersion: null,
  };
}

/** Campo del cuerpo de PL-03 → campo del formulario. El código solo se ve (y se marca) en una división. */
type MarkableField = Exclude<Field, 'type'>;

function formFieldOf(serverField: string, type: RegisterPlaceRequest['type']): MarkableField | null {
  if (serverField === 'parentId' || serverField === 'officialName') return serverField;
  const isCode = serverField === 'canonicalCode' || serverField.startsWith('canonicalCode.');
  return isCode && type === 'AdministrativeDivision' ? 'code' : null;
}

/** El nombre de una localidad ya lo tiene un hermano (`409` `geo.place.name_duplicate`, D-1044): se marca en «Nombre oficial». */
const NAME_DUPLICATE_TEXT = 'Ya hay un lugar con ese nombre dentro del mismo lugar superior. Revisa si ya está registrado o usa un nombre que lo distinga.';

const SERVER_FIELD_TEXT: Readonly<Record<MarkableField, { readonly required: string; readonly other: string }>> = {
  parentId: { required: 'Elige un lugar superior vigente.', other: 'Elige un lugar superior vigente.' },
  officialName: { required: 'Escribe el nombre oficial.', other: 'El nombre admite de 2 a 200 caracteres.' },
  code: { required: 'Escribe el código oficial.', other: 'El código no tiene el formato del esquema.' },
};

/**
 * Un `400` `validation.failed` de PL-03 en su campo (G-1473): solo si el campo está en el formulario. Si no lo está, no hay
 * nada que marcar y el error va al aviso general, nunca a «Revisa los campos marcados» sin ningún campo marcado. El `409`
 * `geo.place.name_duplicate` de una localidad (D-1044) se marca en «Nombre oficial», con su texto amable.
 */
function placeFieldErrors(error: unknown, type: RegisterPlaceRequest['type']): FieldErrors | null {
  if (hasProblemCode(error, 'geo.place.name_duplicate')) return { officialName: NAME_DUPLICATE_TEXT };
  const invalid = serverFieldIssue(error);
  const field = invalid === null ? null : formFieldOf(invalid.field, type);
  if (invalid === null || field === null) return null;
  const text = SERVER_FIELD_TEXT[field];
  return { [field]: invalid.issue.kind === 'required' ? text.required : text.other };
}

interface SavePlaceArgs {
  readonly gateway: ReturnType<typeof useMdmGateway>;
  readonly request: RegisterPlaceRequest;
  readonly session: ReturnType<typeof useMdmSession>;
  readonly queryClient: ReturnType<typeof useQueryClient>;
  readonly snackbar: ReturnType<typeof useSnackbar>;
  readonly navigate: ReturnType<typeof useNavigate>;
  readonly onClose: () => void;
  readonly setErrors: Dispatch<SetStateAction<FieldErrors>>;
}

async function savePlace({ gateway, request, session, queryClient, snackbar, navigate, onClose, setErrors }: SavePlaceArgs): Promise<SubmitResult> {
  const outcome = await attemptWrite(() => gateway.registerPlace(request));
  if (outcome.kind === 'saved') {
    await queryClient.invalidateQueries({ queryKey: ['mdm', session.role, 'geo', 'places'] });
    await queryClient.invalidateQueries({ queryKey: ['mdm', session.role, 'geo', 'place-parents'] });
    snackbar.show({ text: `Lugar «${request.officialName}» registrado.` });
    onClose();
    await navigate(placePath(outcome.value.id));
    return { kind: 'idle' };
  }
  const error = outcome.kind === 'rejected' ? outcome.error : new Error('El servidor rechazó la creación del lugar por un conflicto.');
  logProblem('PL-03', error);
  const fieldErrors = placeFieldErrors(error, request.type);
  if (fieldErrors !== null) {
    setErrors(fieldErrors);
    return { kind: 'invalid' };
  }
  return { kind: 'failed', error };
}

function retryLookups(refetchers: ReadonlyArray<() => Promise<unknown>>): void {
  for (const refetch of refetchers) void refetch();
}

interface PlaceLookupRefetchers {
  readonly parents: () => Promise<unknown>;
  readonly schema: () => Promise<unknown>;
  readonly schemes: () => Promise<unknown>;
}

export function retryPlaceLookups(refetchers: PlaceLookupRefetchers, hasParent: boolean): void {
  retryLookups([
    refetchers.parents,
    ...(hasParent ? [refetchers.schema, refetchers.schemes] : []),
  ]);
}

interface SubmitPlaceArgs {
  readonly draft: Draft;
  readonly setup: PlaceSetup | undefined;
  readonly ready: boolean;
  readonly setErrors: Dispatch<SetStateAction<FieldErrors>>;
  readonly saveContext: Omit<SavePlaceArgs, 'request' | 'setErrors'>;
}

export async function submitPlace({ draft, setup, ready, setErrors, saveContext }: SubmitPlaceArgs): Promise<SubmitResult> {
  const errors = validateDraft(draft, setup);
  setErrors(errors);
  if (Object.keys(errors).length > 0) return { kind: 'invalid' };
  if (!ready || setup === undefined) return { kind: 'idle' };
  return savePlace({ ...saveContext, setErrors, request: placeRequest(draft, setup) });
}

function usePlaceLookups(
  gateway: ReturnType<typeof useMdmGateway>,
  role: ReturnType<typeof useMdmSession>['role'],
  countryCode: string | null,
) {
  const schema = useQuery({
    queryKey: ['mdm', role, 'geo', 'territorial-schema', countryCode],
    queryFn: ({ signal }) => gateway.getTerritorialSchema(countryCode ?? '', { signal }),
    enabled: countryCode !== null,
  });
  const schemes = useQuery({
    queryKey: ['mdm', role, 'geo', 'code-schemes', countryCode],
    queryFn: ({ signal }) =>
      gateway.listCodeSchemes({ includeInactive: false, countryCode, appliesTo: 'AdministrativeDivision' }, { signal }),
    enabled: countryCode !== null,
  });
  return { schema, schemes };
}

interface PlaceFormResourcesInput {
  readonly gateway: ReturnType<typeof useMdmGateway>;
  readonly role: ReturnType<typeof useMdmSession>['role'];
  readonly draft: Draft;
  readonly parent: PlaceSummary | undefined;
  readonly parentsReady: boolean;
}

function placeFormReady({
  isDivision,
  setup,
  parentsReady,
  schemaReady,
  schemesReady,
  sourcesReady,
}: {
  readonly isDivision: boolean;
  readonly setup: PlaceSetup | undefined;
  readonly parentsReady: boolean;
  readonly schemaReady: boolean;
  readonly schemesReady: boolean;
  readonly sourcesReady: boolean;
}): boolean {
  return resourcesReady(setup, [
    parentsReady,
    ...(isDivision ? [schemaReady, schemesReady] : []),
    sourcesReady,
  ]);
}

function placeFormLoadError(
  isDivision: boolean,
  schemaError: Error | null,
  schemesError: Error | null,
): Error | null {
  return isDivision ? schemaError ?? schemesError : null;
}

function placeFormLevelLabel(
  isDivision: boolean,
  parent: PlaceSummary | undefined,
  level: TerritorialSchema['levels'][number] | undefined,
  schemaFailed: boolean,
): string {
  return isDivision ? levelText(parent, level, schemaFailed) : 'Localidad';
}

/** La fuente del código: la del esquema canónico o, sin esquema (localidad), la propia de Organización. */
function sourceCodeOf(scheme: CodeScheme | undefined): string {
  return scheme?.defaultSourceCode ?? 'ORG';
}

function placeCodeHelp(scheme: CodeScheme | undefined): string {
  return scheme === undefined ? 'El esquema canónico lo determina la escalera del país.' : describePlaceCodeFormat(scheme.valuePattern);
}

export function usePlaceFormResources({ gateway, role, draft, parent, parentsReady }: PlaceFormResourcesInput) {
  const isDivision = draft.type === 'AdministrativeDivision';
  const { schema, schemes } = usePlaceLookups(gateway, role, isDivision ? parent?.countryCode ?? null : null);
  const level = isDivision ? nextLevel(schema.data, parent) : undefined;
  const scheme = isDivision ? findScheme(schemes.data?.items, level) : undefined;
  const sourceCode = sourceCodeOf(scheme);
  const setup = placeSetup({ type: draft.type, parent, level, scheme, sourceCode });
  const ready = placeFormReady({
    isDivision,
    setup,
    parentsReady,
    schemaReady: schema.isSuccess,
    schemesReady: schemes.isSuccess,
    sourcesReady: true,
  });
  const loadError = parentsReady ? placeFormLoadError(isDivision, schema.error, schemes.error) : null;
  const levelLabel = placeFormLevelLabel(isDivision, parent, level, schema.isError);
  const codeHelp = placeCodeHelp(scheme);
  return { schema, schemes, level, scheme, setup, ready, loadError, levelLabel, codeHelp };
}
