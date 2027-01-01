import { EMPTY_PLACE_QUERY, hasProblemCode, type CountrySummary } from '@mdm/contracts';
import { ErrorSummary, TextField, useSnackbar } from '@suite/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCountryName } from '../../../application/countries.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { portKeys } from '../../../application/port-queries.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { useTenantCountry, useToday } from '../../../application/tenant-region.ts';
import {
  PORT_NAME_MAX,
  normalizeLocationPart,
  unLocodeOf,
  validateNewPort,
  type PortAttributesDraft,
  type PortField,
} from '../../../domain/port-form.ts';
import { AsyncCombobox, type ComboboxResults } from '../../common/AsyncCombobox.tsx';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { portPath } from '../../mdm-roots.ts';
import { PORT_FORM_TEXTS as F } from './texts.ts';
import { AttributeFields, messagesOf, summaryOf, useFieldIds, type FieldErrors } from './PortAttributeFields.tsx';

/* Alta de un puerto: país, parte de ubicación, nombre, división superior y atributos (G-1867). */

const DEBOUNCE_MS = 250;
const MIN_DIVISION_CHARS = 2;

function useDebounced(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface Division {
  readonly id: string;
  readonly label: string;
}

/** Divisiones vigentes del país elegido que coinciden con lo escrito (PL-01). */
function useDivisionResults(countryCode: string | null, text: string, picked: Division | null): { readonly results: ComboboxResults; readonly retry: () => void } {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const settled = useDebounced(text.trim());
  const searching = picked === null && countryCode !== null && settled.length >= MIN_DIVISION_CHARS;
  const search = useQuery({
    queryKey: ['mdm', role, 'geo', 'port-divisions', countryCode, settled],
    queryFn: ({ signal }) => gateway.searchPlaces({ ...EMPTY_PLACE_QUERY, name: settled, countryCode, type: 'AdministrativeDivision', statuses: ['Active'], pageSize: 20 }, { signal }),
    enabled: searching,
  });
  const typing = picked === null && text.trim() !== settled;
  let results: ComboboxResults;
  if (!searching) results = { kind: typing && text.trim().length >= MIN_DIVISION_CHARS ? 'loading' : 'idle' };
  else if (typing || search.isPending) results = { kind: 'loading' };
  else if (search.isError) results = { kind: 'error' };
  else results = { kind: 'ready', options: search.data.items.map((item) => ({ id: item.id, label: item.displayPath })) };
  return { results, retry: () => void search.refetch() };
}

/** El país elegido si MDM no tiene sus divisiones: el puerto cuelga de él. Nulo si las tiene o si aún no se sabe. */
function useCountryWithoutDivisions(countryCode: string | null): CountrySummary | null {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const countries = useQuery(mdmQueries.countries(gateway, role));
  return countries.data?.items.find((country) => country.alpha2 === countryCode && country.levelCount === 0) ?? null;
}

interface PortParent {
  /** País del que cuelga el puerto si MDM no tiene sus divisiones. */
  readonly wholeCountry: CountrySummary | null;
  readonly division: Division | null;
  readonly parentId: string | null;
  readonly text: string;
  readonly search: ReturnType<typeof useDivisionResults>;
  readonly change: (text: string, division: Division | null) => void;
}

/** El lugar que contendrá el puerto: una división del país elegido, o el país mismo. */
function usePortParent(countryCode: string | null): PortParent {
  const [text, setText] = useState('');
  const [division, setDivision] = useState<Division | null>(null);
  const wholeCountry = useCountryWithoutDivisions(countryCode);
  const search = useDivisionResults(countryCode, text, division);
  const change = (next: string, picked: Division | null): void => {
    setText(next);
    setDivision(picked);
  };
  return { wholeCountry, division, parentId: wholeCountry?.placeId ?? division?.id ?? null, text, search, change };
}

interface ParentFieldProps {
  readonly parent: PortParent;
  readonly fieldId: string;
  readonly error: string | undefined;
  readonly readOnly: boolean;
  readonly onEdit: () => void;
}

function ParentField({ parent, fieldId, error, readOnly, onEdit }: ParentFieldProps) {
  if (parent.wholeCountry !== null) return <p className="text-body-medium text-on-surface-variant">{F.hangsFromCountry(parent.wholeCountry.officialName)}</p>;
  return (
    <AsyncCombobox
      label={F.division}
      fieldId={fieldId}
      required
      help={F.divisionHelp}
      error={error}
      text={parent.text}
      onTextChange={(next) => {
        parent.change(next, null);
        onEdit();
      }}
      results={parent.search.results}
      onSelect={(option) => parent.change(option.label, { id: option.id, label: option.label })}
      onRetry={parent.search.retry}
      emptyText={F.divisionNone}
      countText={F.divisionMatches}
      readOnly={readOnly}
    />
  );
}

/** Rechazos del servidor que pertenecen a un campo del alta (RC-07): se muestran en él sin cerrar ni perder lo escrito. */
function newPortRejection(error: unknown, country: string): FieldErrors | null {
  if (hasProblemCode(error, 'geo.code.invalid_format')) return { locationPart: F.issues.locationPart.format };
  if (hasProblemCode(error, 'geo.code.country_mismatch')) return { parentId: F.countryMismatch(country) };
  if (hasProblemCode(error, 'geo.place.parent_level_invalid') || hasProblemCode(error, 'geo.place.parent_not_found') || hasProblemCode(error, 'geo.place.parent_inactive')) {
    return { parentId: problemSentence(error) };
  }
  if (hasProblemCode(error, 'geo.trade_location.function_deprecated')) return { functions: problemSentence(error) };
  return null;
}

/**
 * D-CEX-10 en alta (US-CEX-022; TL-02 con `geo.approve` y motivo): el UN/LOCODE empieza por el país elegido, la división
 * es del mismo país (o el país mismo, si MDM no tiene sus divisiones) y «Frontera (heredada)» no se ofrece. Al guardar se abre la ficha nueva, de origen «Manual».
 */
export function NewPortSheet({ onClose }: { readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const countryName = useCountryName();
  const formId = useId();
  const ids = useFieldIds();
  const [countryCode, setCountryCode] = useState<string | null>(useTenantCountry());
  const [locationPart, setLocationPart] = useState('');
  const [officialName, setOfficialName] = useState('');
  const parent = usePortParent(countryCode);
  const { parentId } = parent;
  const today = useToday();
  const [attributes, setAttributes] = useState<PortAttributesDraft>(() => ({ functions: [], uneceStatus: null, uneceStatusDate: today, iataCode: '', reason: '' }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const saved = useRef(false);
  const clear = (field: PortField): void => setErrors((previous) => ({ ...previous, [field]: undefined }));

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    setDuplicate(null);
    const found = messagesOf(validateNewPort({ ...attributes, countryCode, locationPart, officialName, parentId }), F.newReasonRequired);
    setErrors(found);
    if (countryCode === null || parentId === null || Object.keys(found).length > 0) return { kind: 'invalid' };
    const unLocode = unLocodeOf(countryCode, locationPart);
    const outcome = await attemptWrite(() =>
      gateway.registerTradeLocation({
        unLocode,
        officialName: officialName.trim(),
        nameWithoutDiacritics: null,
        parentId,
        functions: attributes.functions,
        uneceStatus: attributes.uneceStatus ?? 'RQ',
        uneceStatusDate: attributes.uneceStatusDate,
        iataCode: attributes.iataCode.trim() === '' ? null : attributes.iataCode.trim().toUpperCase(),
        geoReference: null,
        // El código es de UN/LOCODE aunque el alta sea manual: su licencia es la de UNECE (uso interno, G-616).
        sourceCode: 'UNECE',
        sourceVersion: null,
        reason: attributes.reason.trim(),
      }),
    );
    if (outcome.kind === 'saved') {
      saved.current = true;
      await queryClient.invalidateQueries({ queryKey: portKeys.search(session.role) });
      snackbar.show({ text: F.created(officialName.trim()) });
      onClose();
      void navigate(portPath(unLocode));
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'geo.code.duplicate')) {
      setDuplicate(unLocode);
      setErrors({ locationPart: F.duplicate(unLocode) });
      return { kind: 'invalid' };
    }
    const rejection = newPortRejection(outcome.error, countryName(countryCode));
    if (rejection !== null) {
      setErrors(rejection);
      return { kind: 'invalid' };
    }
    logProblem('TL-02', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  const dirty = locationPart !== '' || officialName !== '' || parent.division !== null || attributes.functions.length > 0 || attributes.uneceStatus !== null || attributes.reason !== '' || attributes.iataCode !== '';
  const summary = summaryOf(errors, ids);

  return (
    <FormSheet
      title={F.newTitle}
      formId={formId}
      submitLabel={F.create}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={dirty}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <CountrySelect
        fieldId={ids.countryCode}
        label={F.country}
        required
        value={countryCode ?? ''}
        readOnly={submit.pending}
        error={errors.countryCode}
        onChange={(alpha2) => {
          setCountryCode(alpha2 === '' ? null : alpha2);
          parent.change('', null);
          clear('countryCode');
        }}
      />
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="mt-4 inline-flex h-6 min-w-10 items-center justify-center rounded-sm bg-surface-container-highest px-2 text-body-large tabular-nums" translate="no">
          {countryCode ?? '··'}
        </span>
        <TextField
          fieldId={ids.locationPart}
          data-autofocus=""
          className="flex-1"
          label={F.unLocode}
          required
          value={locationPart}
          maxLength={3}
          autoComplete="off"
          readOnly={submit.pending || countryCode === null}
          help={countryCode === null ? F.unLocodeNeedsCountry : F.unLocodeHelp(countryCode)}
          error={errors.locationPart}
          onChange={(event) => {
            setLocationPart(normalizeLocationPart(event.target.value));
            clear('locationPart');
            setDuplicate(null);
          }}
        />
      </div>
      {duplicate !== null && (
        <Link to={portPath(duplicate)} className="-mt-2 text-body-medium text-primary underline underline-offset-4">
          {F.viewDuplicate(duplicate)}
        </Link>
      )}
      <TextField
        fieldId={ids.officialName}
        label={F.name}
        required
        value={officialName}
        maxLength={PORT_NAME_MAX}
        readOnly={submit.pending}
        error={errors.officialName}
        onChange={(event) => {
          setOfficialName(event.target.value);
          clear('officialName');
        }}
      />
      <ParentField
        parent={parent}
        fieldId={ids.parentId}
        error={errors.parentId}
        readOnly={submit.pending || countryCode === null}
        onEdit={() => clear('parentId')}
      />
      <AttributeFields
        ids={ids}
        errors={errors}
        {...attributes}
        reasonHelp={F.newReasonHelp}
        readOnly={submit.pending}
        dateRequired
        onChange={(change, field) => {
          setAttributes((previous) => ({ ...previous, ...change }));
          clear(field);
        }}
      />
    </FormSheet>
  );
}
