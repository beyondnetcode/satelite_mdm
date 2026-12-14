import type { CodeScheme, TerritorialLevelInput, TerritorialSchema, TerritorialSchemaInput } from '@mdm/contracts';
import { ErrorSummary, LoadError, SelectField, TextField, useSnackbar } from '@suite/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { TERRITORIAL_CHANGE_TEXTS as T } from './texts.ts';

interface LevelDraft {
  readonly localLabel: string;
  readonly schemeCode: string;
  readonly addressLevel: string;
}

interface FieldError {
  readonly fieldId: string;
  readonly message: string;
}

interface ValidationInput {
  readonly levels: readonly LevelDraft[];
  readonly schemes: readonly CodeScheme[];
  readonly usesPostalCode: boolean;
  readonly postalCodePattern: string;
  readonly formId: string;
}

function schemeOptions(schemes: readonly CodeScheme[]) {
  return schemes.map((scheme) => ({ id: scheme.code, name: `${scheme.code} · ${scheme.name}` }));
}

function buildLevels(levels: readonly LevelDraft[], schemes: readonly CodeScheme[]): readonly TerritorialLevelInput[] {
  const defaultScheme = schemes.find((scheme) => scheme.isCanonical)?.code ?? '';
  return levels.map((level, index) => ({
    order: index + 1,
    canonicalLabel: `ADM${index + 1}` as TerritorialLevelInput['canonicalLabel'],
    localLabel: level.localLabel.trim(),
    canonicalSchemeCode: level.schemeCode || defaultScheme,
    isAddressLevel: level.addressLevel === 'true',
  }));
}

function makeRequest(
  levels: readonly LevelDraft[],
  schemes: readonly CodeScheme[],
  usesPostalCode: boolean,
  postalCodePattern: string,
): TerritorialSchemaInput {
  return {
    levels: buildLevels(levels, schemes),
    usesPostalCode,
    postalCodePattern: usesPostalCode ? postalCodePattern.trim() : null,
  };
}

function validateLevels({
  levels,
  schemes,
  usesPostalCode,
  postalCodePattern,
  formId,
}: ValidationInput): readonly FieldError[] {
  const errors = levels.flatMap((level, index) => {
    const missingLabel = level.localLabel.trim().length === 0;
    const unavailableScheme = !schemes.some((scheme) => scheme.code === level.schemeCode || (
      level.schemeCode.length === 0 && scheme.isCanonical
    ));
    return [
      ...(missingLabel ? [{ fieldId: `${formId}-label-${index + 1}`, message: 'Escribe el nombre local del nivel.' }] : []),
      ...(unavailableScheme ? [{ fieldId: `${formId}-scheme-${index + 1}`, message: 'Elige un esquema canónico disponible.' }] : []),
    ];
  });
  if (levels.filter((level) => level.addressLevel === 'true').length > 1) {
    errors.push({ fieldId: `${formId}-address-${levels.findIndex((level) => level.addressLevel === 'true') + 1}`, message: 'Solo un nivel puede marcarse para direcciones.' });
  }
  if (usesPostalCode && postalCodePattern.trim().length === 0) {
    errors.push({ fieldId: `${formId}-postal-pattern`, message: 'Indica el patrón del código postal.' });
  }
  return errors;
}

function resizeLevels(current: readonly LevelDraft[], count: number): readonly LevelDraft[] {
  return Array.from({ length: count }, (_, index) => current[index] ?? ({
    localLabel: '',
    schemeCode: '',
    addressLevel: 'false',
  }));
}

function LevelFields({
  formId,
  levels,
  schemes,
  errors,
  locked,
  onChange,
}: {
  readonly formId: string;
  readonly levels: readonly LevelDraft[];
  readonly schemes: readonly CodeScheme[];
  readonly errors: readonly FieldError[];
  /** Nivel (orden) → lugares que ya tiene: su sistema de códigos no se puede cambiar (`geo.country.level_in_use`). */
  readonly locked: ReadonlyMap<number, number>;
  readonly onChange: (index: number, field: keyof LevelDraft, value: string) => void;
}) {
  const options = schemeOptions(schemes);
  const defaultScheme = schemes.find((scheme) => scheme.isCanonical)?.code ?? '';
  return (
    <>
      {levels.map((level, index) => {
        const order = index + 1;
        return (
          <fieldset key={order} className="flex flex-col gap-3 rounded-md border border-outline-variant p-3">
            <legend className="px-1 text-label-large">Nivel ADM{order}</legend>
            <TextField
              label="Nombre local"
              required
              fieldId={`${formId}-label-${order}`}
              value={level.localLabel}
              maxLength={100}
              error={errors.find((error) => error.fieldId === `${formId}-label-${order}`)?.message}
              onChange={(event) => onChange(index, 'localLabel', event.target.value)}
            />
            <SelectField
              label="Esquema canónico"
              required
              fieldId={`${formId}-scheme-${order}`}
              value={level.schemeCode || defaultScheme}
              options={options}
              disabled={locked.has(order)}
              help={locked.has(order) ? T.schemeLocked(locked.get(order) ?? 0) : undefined}
              error={errors.find((error) => error.fieldId === `${formId}-scheme-${order}`)?.message}
              onChange={(event) => onChange(index, 'schemeCode', event.target.value)}
            />
            <SelectField
              label="Nivel para direcciones"
              fieldId={`${formId}-address-${order}`}
              value={level.addressLevel}
              options={[{ id: 'false', name: 'No' }, { id: 'true', name: 'Sí' }]}
              onChange={(event) => onChange(index, 'addressLevel', event.target.value)}
            />
          </fieldset>
        );
      })}
    </>
  );
}

function draftsOf(schema: TerritorialSchema | undefined): readonly LevelDraft[] {
  if (schema === undefined) return [{ localLabel: '', schemeCode: '', addressLevel: 'false' }];
  return schema.levels.map((level) => ({ localLabel: level.localLabel, schemeCode: level.canonicalSchemeCode, addressLevel: level.isAddressLevel ? 'true' : 'false' }));
}

/** Niveles que ya tienen lugares: no se pueden quitar ni recodificar. */
function lockedLevels(schema: TerritorialSchema | undefined): ReadonlyMap<number, number> {
  return new Map((schema?.levels ?? []).filter((level) => level.placeCount > 0).map((level) => [level.order, level.placeCount] as const));
}

interface SchemaDraft {
  readonly levels: readonly LevelDraft[];
  readonly usesPostalCode: boolean;
  readonly postalCodePattern: string;
}

function schemaCopy(changing: boolean, countryName: string) {
  if (changing) return { title: T.changeTitle(countryName), submit: T.changeSubmit, intro: T.changeIntro, saved: T.changed(countryName) };
  return {
    title: `Definir escalera de ${countryName}`,
    submit: 'Declarar escalera',
    intro: 'La escalera puede tener de uno a seis niveles. Déjala sin declarar si el país no maneja divisiones administrativas.',
    saved: `Escalera territorial de «${countryName}» declarada.`,
  };
}

/** Al cambiar, cualquier diferencia con lo cargado; al declarar, cualquier cosa escrita. */
function isDirty(changing: boolean, draft: SchemaDraft, initial: SchemaDraft): boolean {
  if (changing) return JSON.stringify(draft) !== JSON.stringify(initial);
  return draft.levels.some((level) => level.localLabel.length > 0 || level.schemeCode.length > 0) || draft.usesPostalCode || draft.postalCodePattern.length > 0;
}

/** Cantidades de niveles que se pueden elegir: no menos que el último nivel con lugares. */
function levelCountOptions(minLevels: number) {
  const first = Math.max(minLevels, 1);
  return [
    ...(minLevels === 0 ? [{ id: '0', name: 'Sin niveles territoriales' }] : []),
    ...Array.from({ length: 6 - first + 1 }, (_, index) => ({ id: String(index + first), name: String(index + first) })),
  ];
}

/**
 * Declarar (sin `current`: CO-06 con `If-None-Match: *`) o cambiar (con `current`: CO-06 con la versión de la escalera
 * en `If-Match`, G-779; `geo.approve`) la escalera territorial de un país. Al cambiarla, los niveles con lugares no se
 * pueden quitar ni recodificar; las etiquetas, los niveles nuevos al final y el código postal sí. Ante `412`,
 * «Recargar y revisar» lee la escalera vigente y conserva el borrador.
 */
export function TerritorialSchemaSheet({
  countryCode,
  countryName,
  current,
  onClose,
}: {
  readonly countryCode: string;
  readonly countryName: string;
  readonly current?: TerritorialSchema | undefined;
  readonly onClose: () => void;
}) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const formId = useId();
  const changing = current !== undefined;
  const [initial] = useState<SchemaDraft>(() => ({ levels: draftsOf(current), usesPostalCode: current?.usesPostalCode ?? false, postalCodePattern: current?.postalCodePattern ?? '' }));
  const copy = schemaCopy(changing, countryName);
  const [levels, setLevels] = useState<readonly LevelDraft[]>(initial.levels);
  const [usesPostalCode, setUsesPostalCode] = useState(initial.usesPostalCode);
  const [postalCodePattern, setPostalCodePattern] = useState(initial.postalCodePattern);
  const [loaded, setLoaded] = useState(current);
  const [reloading, setReloading] = useState(false);
  const locked = lockedLevels(loaded);
  const minLevels = Math.max(0, ...locked.keys());
  const [errors, setErrors] = useState<readonly FieldError[]>([]);
  const schemes = useQuery({
    queryKey: ['mdm', session.role, 'geo', 'code-schemes', countryCode, 'AdministrativeDivision'],
    queryFn: ({ signal }) => gateway.listCodeSchemes({ includeInactive: false, countryCode, appliesTo: 'AdministrativeDivision' }, { signal }),
  });
  const availableSchemes = schemes.data?.items ?? [];
  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    const fieldErrors = validateLevels({
      levels,
      schemes: availableSchemes,
      usesPostalCode,
      postalCodePattern,
      formId,
    });
    setErrors(fieldErrors);
    if (fieldErrors.length > 0) return { kind: 'invalid' };
    const request = makeRequest(levels, availableSchemes, usesPostalCode, postalCodePattern);
    const outcome = await attemptWrite(() => (loaded === undefined
      ? gateway.declareTerritorialSchema(countryCode, request)
      : gateway.changeTerritorialSchema(countryCode, request, loaded.version)));
    if (outcome.kind === 'conflict' && changing) return { kind: 'conflict' };
    if (outcome.kind !== 'saved') {
      const error = outcome.kind === 'rejected' ? outcome.error : new Error('El servidor rechazó la escalera territorial por un conflicto.');
      logProblem('CO-06', error);
      return { kind: 'failed', error };
    }
    await queryClient.invalidateQueries({ queryKey: ['mdm', session.role, 'geo'] });
    snackbar.show({ text: copy.saved });
    onClose();
    return { kind: 'idle' };
  });

  async function reload(keepDraft: boolean): Promise<void> {
    setReloading(true);
    try {
      const fresh = await queryClient.query({
        queryKey: ['mdm', session.role, 'geo', 'territorial-schema', countryCode],
        queryFn: ({ signal }) => gateway.getTerritorialSchema(countryCode, { signal }),
        staleTime: 0,
      });
      setLoaded(fresh);
      if (!keepDraft) {
        setLevels(draftsOf(fresh));
        setUsesPostalCode(fresh.usesPostalCode);
        setPostalCodePattern(fresh.postalCodePattern ?? '');
      }
      submit.dismiss();
    } catch {
      // Sin red o sin la escalera: el aviso sigue y «Recargar y revisar» se puede reintentar.
    } finally {
      setReloading(false);
    }
  }

  const summary = errors.map(({ fieldId, message }) => ({ fieldId, message }));
  const dirty = isDirty(changing, { levels, usesPostalCode, postalCodePattern }, initial);

  function updateLevel(index: number, field: keyof LevelDraft, value: string): void {
    setLevels((current) => current.map((level, levelIndex) =>
      levelIndex === index ? { ...level, [field]: value } : level,
    ));
    setErrors((current) => current.filter((error) => !error.fieldId.endsWith(`-${index + 1}`)));
  }

  return (
    <FormSheet
      title={copy.title}
      formId={formId}
      submitLabel={copy.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      disabled={schemes.isLoading || schemes.isError || availableSchemes.length === 0}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            {...(changing ? { onReload: () => void reload(true), onDiscard: () => void reload(false), conflictText: T.conflict } : {})}
            reloading={reloading}
            context={{ notFoundSubject: 'el país' }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          {schemes.isError ? <LoadError subject="los esquemas territoriales" error={schemes.error} onRetry={() => void schemes.refetch()} /> : null}
          <p className="text-body-small text-on-surface-variant">{copy.intro}</p>
        </>
      }
    >
      <SelectField
        label="Cantidad de niveles"
        value={String(levels.length)}
        help={minLevels > 0 ? T.minLevels(minLevels) : undefined}
        options={levelCountOptions(minLevels)}
        onChange={(event) => setLevels((current) => resizeLevels(current, Number(event.target.value)))}
      />
      <LevelFields formId={formId} levels={levels} schemes={availableSchemes} errors={errors} locked={locked} onChange={updateLevel} />
      <SelectField
        label="¿Usa códigos postales?"
        value={usesPostalCode ? 'yes' : 'no'}
        options={[{ id: 'no', name: 'No' }, { id: 'yes', name: 'Sí' }]}
        onChange={(event) => setUsesPostalCode(event.target.value === 'yes')}
      />
      {usesPostalCode ? (
        <TextField
          label="Patrón de código postal"
          required
          fieldId={`${formId}-postal-pattern`}
          value={postalCodePattern}
          error={errors.find((error) => error.fieldId === `${formId}-postal-pattern`)?.message}
          onChange={(event) => setPostalCodePattern(event.target.value)}
        />
      ) : null}
    </FormSheet>
  );
}
