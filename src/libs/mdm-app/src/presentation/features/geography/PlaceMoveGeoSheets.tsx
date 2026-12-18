import { EMPTY_PLACE_QUERY, GEO_PRECISIONS, hasProblemCode, type Place, type PlaceSummary, type Source } from '@mdm/contracts';
import { ErrorSummary, SelectField, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedPlace, type PlaceCache } from '../../../application/place-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import {
  REASON_MAX,
  SOURCE_VERSION_MAX,
  parseCoordinate,
  validateGeoReference,
  validateMove,
  type GeoReferenceIssue,
  type MoveIssue,
} from '../../../domain/place-edit-form.ts';
import { AsyncCombobox, type ComboboxResults } from '../../common/AsyncCombobox.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { useLevelLabel } from './place-display.ts';
import { PLACE_EDIT_TEXTS as E, PLACE_GEOREF_TEXTS as G, PLACE_MOVE_TEXTS as M } from './texts.ts';

interface SheetProps {
  readonly place: Place;
  readonly cache: PlaceCache;
  readonly onClose: () => void;
}

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

function useDebounced(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface PickedParent {
  readonly id: string;
  readonly name: string;
  readonly code: string | null;
}

interface MoveErrors {
  readonly newParentId?: string | undefined;
  readonly reason?: string | undefined;
}

const MOVE_ISSUES = (): Readonly<Record<MoveIssue, string>> => ({ parent_required: M.parentRequired, reason_required: E.reasonRequired });

/** Rechazos del servidor de PL-12, dichos con los nombres del lugar y del lugar superior elegido. */
function moveRejection(error: unknown, ctx: { readonly place: Place; readonly parent: PickedParent; readonly levelLabel: string }): string | null {
  const { place, parent, levelLabel } = ctx;
  if (hasProblemCode(error, 'geo.place.cycle')) return M.cycle(place.officialName, parent.name);
  if (hasProblemCode(error, 'geo.place.parent_level_invalid')) return M.levelInvalid(place.officialName, levelLabel);
  if (hasProblemCode(error, 'geo.place.has_children')) return M.hasChildren(place.officialName);
  if (hasProblemCode(error, 'geo.place.parent_inactive')) return M.parentInactive(parent.name);
  if (hasProblemCode(error, 'geo.place.historical')) return M.parentHistorical(parent.name);
  if (hasProblemCode(error, 'geo.place.parent_not_found')) return M.parentNotFound;
  if (hasProblemCode(error, 'geo.code.hierarchy_mismatch')) {
    const own = place.canonicalCode?.value;
    return own === undefined || parent.code === null ? M.codeMismatchShort(place.officialName, parent.name) : M.codeMismatch(place.officialName, own, parent.name, parent.code);
  }
  return null;
}

function moveErrorsOf(issues: Partial<Record<'newParentId' | 'reason', MoveIssue>>): MoveErrors {
  return {
    ...(issues.newParentId === undefined ? {} : { newParentId: MOVE_ISSUES()[issues.newParentId] }),
    ...(issues.reason === undefined ? {} : { reason: MOVE_ISSUES()[issues.reason] }),
  };
}

interface ComboInput {
  readonly searching: boolean;
  /** Escribió lo suficiente y la búsqueda aún no arranca (espera tras la última tecla). */
  readonly waiting: boolean;
  readonly typing: boolean;
  readonly search: { readonly isPending: boolean; readonly isError: boolean };
  readonly items: readonly PlaceSummary[];
}

/** Estado del combobox como unión discriminada: nada que buscar, buscando, error o resultados. */
function comboResults({ searching, waiting, typing, search, items }: ComboInput): ComboboxResults {
  if (!searching) return { kind: waiting ? 'loading' : 'idle' };
  if (typing || search.isPending) return { kind: 'loading' };
  if (search.isError) return { kind: 'error' };
  return { kind: 'ready', options: items.map((item) => ({ id: item.id, label: item.displayPath })) };
}

/** Candidatos a lugar superior: vigentes, del mismo país y del nivel del actual, sin el actual. */
function useParentCandidates(place: Place, currentParentId: string | null, text: string, enabled: boolean) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const level = (place.level ?? 1) - 1;
  const search = useQuery({
    queryKey: ['mdm', role, 'geo', 'move-parents', place.countryCode, level, text],
    queryFn: ({ signal }) => gateway.searchPlaces({ ...EMPTY_PLACE_QUERY, name: text, countryCode: place.countryCode, level, statuses: ['Active'], pageSize: 20 }, { signal }),
    enabled,
  });
  const items: readonly PlaceSummary[] = (search.data?.items ?? []).filter((item) => item.id !== currentParentId && item.id !== place.id);
  return { search, items };
}

/**
 * Mover un lugar a otro lugar superior (PL-12, G-779; `geo.approve`): corrige un padre mal cargado, no un cambio
 * territorial. Escribe con la versión del lugar; ante `412`, «Recargar y revisar» conserva el borrador. Las reglas
 * (ciclo, nivel, código, lugares dependientes, padre desactivado) las decide el servidor y aquí se explican con nombres.
 */
export function MovePlaceSheet({ place, cache, onClose }: SheetProps) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedPlace(place.version, cache);
  const levelLabel = useLevelLabel([place.countryCode]);
  const currentParent = place.ancestors.at(-1) ?? null;
  const parentLevelName = levelLabel(place.countryCode, (place.level ?? 1) - 1);
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<PickedParent | null>(null);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<MoveErrors>({});
  const saved = useRef(false);
  const settled = useDebounced(text.trim());
  const searching = picked === null && settled.length >= MIN_CHARS;
  const typing = picked === null && text.trim() !== settled;
  const { search, items } = useParentCandidates(place, currentParent?.id ?? null, settled, searching);

  const results = comboResults({ searching, waiting: typing && text.trim().length >= MIN_CHARS, typing, search, items });

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = moveErrorsOf(validateMove({ newParentId: picked?.id ?? '', reason }));
    setErrors(found);
    if (picked === null || Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.movePlace(place.id, { newParentId: picked.id, reason: reason.trim() }, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      // Los lugares superiores guardan cuántos lugares dependen de ellos: se vuelven a leer.
      await queryClient.invalidateQueries({ queryKey: ['mdm', session.role, 'geo', 'place'] });
      snackbar.show({ text: M.saved(place.officialName, picked.name) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const message = moveRejection(outcome.error, { place, parent: picked, levelLabel: parentLevelName });
    if (message !== null) {
      setErrors({ newParentId: message });
      return { kind: 'invalid' };
    }
    logProblem('PL-12', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    if ((await loaded.reload()) === null) return;
    if (!keepDraft) {
      setPicked(null);
      setText('');
      setReason('');
    }
    submit.dismiss();
  }

  const parentId = `${formId}-parent`;
  const reasonId = `${formId}-reason`;
  const summary = [
    ...(errors.newParentId === undefined ? [] : [{ fieldId: parentId, message: errors.newParentId }]),
    ...(errors.reason === undefined ? [] : [{ fieldId: reasonId, message: errors.reason }]),
  ];

  return (
    <FormSheet
      title={M.title(place.officialName)}
      formId={formId}
      submitLabel={M.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={picked !== null || text !== '' || reason !== ''}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload(true)} onDiscard={() => void reload(false)} reloading={loaded.reloading} conflictText={M.conflict} context={{ notFoundSubject: E.notFound }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          <p className="text-body-small text-on-surface-variant">{M.intro}</p>
          <p className="text-body-small text-on-surface-variant">{M.rule(parentLevelName)}</p>
        </>
      }
    >
      <div>
        <p className="text-label-medium text-on-surface-variant">{M.current}</p>
        <p className="text-body-large">{currentParent === null ? '—' : currentParent.officialName}</p>
      </div>
      <AsyncCombobox
        label={M.parentLabel}
        fieldId={parentId}
        required
        help={M.parentHelp}
        error={errors.newParentId}
        text={text}
        onTextChange={(next) => {
          setText(next);
          if (picked !== null) setPicked(null);
          setErrors((previous) => ({ ...previous, newParentId: undefined }));
        }}
        results={results}
        onSelect={(option) => {
          const item = items.find((candidate) => candidate.id === option.id);
          setText(option.label);
          setPicked({ id: option.id, name: item?.officialName ?? option.label, code: item?.canonicalCode?.value ?? null });
        }}
        onRetry={() => void search.refetch()}
        emptyText={M.noMatches}
        countText={M.matches}
        readOnly={submit.pending}
      />
      <TextAreaField
        fieldId={reasonId}
        label={E.reasonLabel}
        required
        help={M.reasonHelp}
        value={reason}
        max={REASON_MAX}
        currentValue={reason}
        readOnly={submit.pending}
        error={errors.reason}
        onChange={(event) => {
          setReason(event.target.value);
          setErrors((previous) => ({ ...previous, reason: undefined }));
        }}
      />
    </FormSheet>
  );
}

type GeoField = 'latitude' | 'longitude' | 'precision' | 'sourceCode' | 'sourceVersion';

const GEO_ISSUES = (): Readonly<Record<GeoReferenceIssue, string>> => ({
  latitude_invalid: G.latitudeInvalid,
  longitude_invalid: G.longitudeInvalid,
  precision_required: G.precisionRequired,
  source_required: G.sourceRequired,
  source_version_long: G.sourceVersionLong,
});

type GeoErrors = Partial<Record<GeoField, string>>;

function initialGeoDraft(place: Place) {
  const point = place.geoReference;
  return {
    latitude: point === null ? '' : String(point.latitude),
    longitude: point === null ? '' : String(point.longitude),
    precision: point?.precision ?? '',
    sourceCode: point?.source.code ?? '',
    sourceVersion: point?.source.version ?? '',
  };
}

/**
 * Fijar o corregir el punto de referencia (PL-13, G-779; `geo.maintain`): latitud y longitud WGS 84, qué tan exacto
 * es y de qué fuente sale (la fuente fija la licencia). Con la versión del lugar en `If-Match`; ante `412`, «Recargar
 * y revisar» conserva el borrador.
 */
export function GeoReferenceSheet({ place, cache, onClose }: SheetProps) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedPlace(place.version, cache);
  const sources = useQuery({ queryKey: ['mdm', session.role, 'geo', 'sources'], queryFn: ({ signal }) => gateway.listSources({ signal }) });
  const [initial] = useState(() => initialGeoDraft(place));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<GeoErrors>({});
  const saved = useRef(false);
  const sourceItems: readonly Source[] = sources.data?.items ?? [];
  const id = (field: GeoField): string => `${formId}-${field}`;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issues = validateGeoReference(draft, GEO_PRECISIONS);
    const found: GeoErrors = Object.fromEntries(Object.entries(issues).map(([field, issue]) => [field, GEO_ISSUES()[issue]]));
    setErrors(found);
    const latitude = parseCoordinate(draft.latitude, 90);
    const longitude = parseCoordinate(draft.longitude, 180);
    const precision = GEO_PRECISIONS.find((item) => item === draft.precision);
    if (Object.keys(found).length > 0 || latitude === null || longitude === null || precision === undefined) return { kind: 'invalid' };
    const request = {
      latitude,
      longitude,
      precision,
      sourceCode: draft.sourceCode,
      sourceVersion: draft.sourceVersion.trim() === '' ? null : draft.sourceVersion.trim(),
    };
    const outcome = await attemptWrite(() => gateway.putGeoReference(place.id, request, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: G.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'geo.source.unknown')) {
      setErrors({ sourceCode: G.sourceRequired });
      return { kind: 'invalid' };
    }
    logProblem('PL-13', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    if (!keepDraft) setDraft(initialGeoDraft(fresh));
    submit.dismiss();
  }

  function change(field: GeoField, value: string): void {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  const fields: readonly GeoField[] = ['latitude', 'longitude', 'precision', 'sourceCode', 'sourceVersion'];
  const summary = fields.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });

  return (
    <FormSheet
      title={G.title(place.officialName)}
      formId={formId}
      submitLabel={G.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={sources.isError}
      dirty={fields.some((field) => draft[field] !== initial[field])}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload(true)} onDiscard={() => void reload(false)} reloading={loaded.reloading} conflictText={G.conflict} context={{ notFoundSubject: E.notFound }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          <p className="text-body-small text-on-surface-variant">{G.intro}</p>
        </>
      }
    >
      <TextField fieldId={id('latitude')} data-autofocus="" label={G.latitude} required inputMode="decimal" autoComplete="off" spellCheck={false} value={draft.latitude} readOnly={submit.pending} help={G.latitudeHelp} error={errors.latitude} onChange={(event) => change('latitude', event.target.value)} />
      <TextField fieldId={id('longitude')} label={G.longitude} required inputMode="decimal" autoComplete="off" spellCheck={false} value={draft.longitude} readOnly={submit.pending} help={G.longitudeHelp} error={errors.longitude} onChange={(event) => change('longitude', event.target.value)} />
      <SelectField
        fieldId={id('precision')}
        label={G.precision}
        required
        options={GEO_PRECISIONS.map((item) => ({ id: item, name: G.precisions[item] }))}
        value={draft.precision}
        help={G.precisionHelp}
        error={errors.precision}
        disabled={submit.pending}
        onChange={(event) => change('precision', event.target.value)}
      />
      <SelectField
        fieldId={id('sourceCode')}
        label={G.source}
        required
        options={sourceItems.map((item) => ({ id: item.code, name: `${item.authority} (${item.code})` }))}
        value={draft.sourceCode}
        error={errors.sourceCode}
        disabled={submit.pending}
        onChange={(event) => change('sourceCode', event.target.value)}
      />
      <TextField fieldId={id('sourceVersion')} label={G.sourceVersion} maxLength={SOURCE_VERSION_MAX} value={draft.sourceVersion} readOnly={submit.pending} error={errors.sourceVersion} onChange={(event) => change('sourceVersion', event.target.value)} />
    </FormSheet>
  );
}
