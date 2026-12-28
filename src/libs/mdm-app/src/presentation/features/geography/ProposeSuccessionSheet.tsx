import { SUCCESSION_TYPES, type Place } from '@mdm/contracts';
import { Checkbox, DateField, ErrorSummary, RadioGroup, SelectField, TextAreaField, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useGeoChangeCache } from '../../../application/geo-change-queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import {
  EMPTY_SUCCESSION, LEGAL_ACT_MAX, SUCCESSION_CODE_MAX, SUCCESSION_NOTE_MAX, hasResults, isSinglePlace, toSuccessionRequest, validateSuccession, withType,
  type SuccessionDraft, type SuccessionField, type SuccessionIssues,
} from '../../../domain/succession-form.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { successionPath } from '../../mdm-roots.ts';
import { SUCCESSION_TEXTS as T } from './change-texts.ts';
import { useSchemeName } from './place-display.ts';
import { PlacesField, type PlaceScope } from './PlacesField.tsx';
import { useGeoWrite } from './use-geo-write.ts';

interface FieldsProps {
  readonly draft: SuccessionDraft;
  readonly change: (part: Partial<SuccessionDraft>) => void;
  readonly idOf: (field: SuccessionField) => string;
  readonly errorOf: (field: SuccessionField) => string | undefined;
  readonly readOnly: boolean;
}

/** Tras el primer lugar, los demás se buscan en su país y su nivel, como exige la sucesión. */
function scopeOf(draft: SuccessionDraft, offset = 0): PlaceScope {
  const [first] = [...draft.places, ...draft.results];
  const level = first?.level ?? null;
  const target = level === null ? null : level + offset;
  return { countryCode: first?.countryCode ?? null, level: target, type: target === 0 ? 'Country' : 'AdministrativeDivision' };
}

/** Los códigos vigentes del lugar elegido: solo se cambia uno que ya tiene. */
function CodeFields({ draft, change, idOf, errorOf, readOnly }: FieldsProps) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const schemeName = useSchemeName();
  const placeId = draft.places[0]?.id ?? '';
  const place = useQuery<Place>({ queryKey: ['mdm', role, 'geo', 'place', placeId], queryFn: ({ signal }) => gateway.getPlace(placeId, { signal }), enabled: placeId !== '' });
  const codes = (placeId === '' ? [] : (place.data?.codes ?? [])).filter((code) => code.validTo === null);
  return (
    <>
      <SelectField
        fieldId={idOf('schemeCode')}
        label={T.scheme}
        required
        value={draft.schemeCode}
        error={errorOf('schemeCode')}
        options={codes.map((code) => ({ id: code.schemeCode, name: `${schemeName(code.schemeCode)} ${code.value}` }))}
        onChange={(event) => change({ schemeCode: event.target.value })}
      />
      <TextField fieldId={idOf('codeValue')} label={T.codeValue} required value={draft.codeValue} maxLength={SUCCESSION_CODE_MAX} readOnly={readOnly} error={errorOf('codeValue')} onChange={(event) => change({ codeValue: event.target.value })} />
    </>
  );
}

function ResultFields({ draft, change, idOf, errorOf, readOnly }: FieldsProps) {
  const { type } = draft;
  if (type !== 'Split' && type !== 'Creation') return null;
  return (
    <>
      {type === 'Split' && <Checkbox label={T.continues} checked={draft.continues} readOnly={readOnly} onChange={(continues) => change({ continues })} />}
      <PlacesField
        label={T.resultsLabel[type]}
        fieldId={idOf('results')}
        help={T.resultsHelp}
        error={errorOf('results')}
        required
        single={type === 'Creation'}
        picked={draft.results}
        scope={scopeOf(draft)}
        excluded={draft.places.map((place) => place.id)}
        readOnly={readOnly}
        onChange={(results) => change({ results })}
      />
    </>
  );
}

/** Lo que pide cada tipo además de los lugares y la norma. */
function TypeFields(props: FieldsProps) {
  const { draft, change, idOf, errorOf, readOnly } = props;
  if (hasResults(draft.type)) return <ResultFields {...props} />;
  switch (draft.type) {
    case 'Merge':
      if (draft.places.length < 2) return null;
      return (
        <div className="flex flex-col gap-1">
          <RadioGroup legend={T.kept} help={T.keptHelp} fieldId={idOf('keptId')} options={draft.places.map((place) => ({ value: place.id, label: place.label }))} value={draft.keptId} readOnly={readOnly} onChange={(keptId) => change({ keptId })} />
          {errorOf('keptId') !== undefined && <p className="text-body-small text-error">{errorOf('keptId')}</p>}
        </div>
      );
    case 'Rename':
      return <TextField fieldId={idOf('newName')} label={T.newName} required value={draft.newName} maxLength={200} readOnly={readOnly} error={errorOf('newName')} onChange={(event) => change({ newName: event.target.value })} />;
    case 'Recoding':
      return <CodeFields {...props} />;
    case 'Reassignment':
      if (draft.places.length === 0) return null;
      return (
        <PlacesField label={T.newParent} fieldId={idOf('newParent')} error={errorOf('newParent')} required single picked={draft.newParent === null ? [] : [draft.newParent]} scope={scopeOf(draft, -1)} readOnly={readOnly} onChange={([newParent]) => change({ newParent: newParent ?? null })} />
      );
    default:
      return null;
  }
}

/** Cambiar los lugares deshace lo que dependía de ellos: cuál queda, qué código y qué lugar superior. */
function withPlaces(draft: SuccessionDraft, places: SuccessionDraft['places']): SuccessionDraft {
  return { ...draft, places, keptId: places.some((place) => place.id === draft.keptId) ? draft.keptId : '', schemeCode: '', newParent: null };
}

function errorsOf(issues: SuccessionIssues, idOf: (field: SuccessionField) => string) {
  return (Object.keys(issues) as SuccessionField[]).map((field) => ({ fieldId: idOf(field), message: T.fieldIssues[field] }));
}

/**
 * Proponer una sucesión (SU-02, `geo.maintain`): qué lugares cambian, cuáles quedan, con qué norma y desde cuándo. No cambia nada: la
 * decide otra persona en su ficha.
 */
export function ProposeSuccessionSheet({ onClose }: { readonly onClose: () => void }) {
  const gateway = useMdmGateway();
  const cache = useGeoChangeCache();
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const formId = useId();
  const [draft, setDraft] = useState(EMPTY_SUCCESSION);
  const [checked, setChecked] = useState(false);
  const issues = validateSuccession(draft);
  const idOf = (field: SuccessionField): string => `${formId}-${field}`;
  const errorOf = (field: SuccessionField): string | undefined => (checked && issues[field] === true ? T.fieldIssues[field] : undefined);
  const change = (part: Partial<SuccessionDraft>): void => setDraft((previous) => ({ ...previous, ...part }));
  const submit = useGeoWrite({
    operation: 'SU-02',
    validate: () => {
      setChecked(true);
      return Object.keys(issues).length === 0;
    },
    write: () => gateway.proposeSuccession(toSuccessionRequest(draft)),
    onSaved: async ({ id }) => {
      await cache.afterSuccession();
      snackbar.show({ text: T.proposed });
      onClose();
      await navigate(successionPath(id));
    },
  });
  return (
    <FormSheet
      title={T.propose}
      formId={formId}
      submitLabel={T.proposeSubmit}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={draft !== EMPTY_SUCCESSION}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? errorsOf(issues, idOf) : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          <p className="text-body-small text-on-surface-variant">{T.proposeIntro}</p>
        </>
      }
    >
      <SelectField
        data-autofocus=""
        label={T.typeLabel}
        required
        value={draft.type}
        options={SUCCESSION_TYPES.map((type) => ({ id: type, name: T.types[type] }))}
        onChange={(event) => setDraft((previous) => withType(previous, SUCCESSION_TYPES.find((type) => type === event.target.value) ?? previous.type))}
      />
      <PlacesField
        key={draft.type}
        label={T.placesLabel[draft.type]}
        fieldId={idOf('places')}
        help={T.placesHelp}
        error={errorOf('places')}
        required
        single={isSinglePlace(draft.type)}
        picked={draft.places}
        scope={scopeOf(draft)}
        excluded={draft.results.map((place) => place.id)}
        readOnly={submit.pending}
        onChange={(places) => setDraft((previous) => withPlaces(previous, places))}
      />
      <TypeFields draft={draft} change={change} idOf={idOf} errorOf={errorOf} readOnly={submit.pending} />
      <TextField fieldId={idOf('legalAct')} label={T.legalAct} required help={T.legalActHelp} value={draft.legalAct} maxLength={LEGAL_ACT_MAX} readOnly={submit.pending} error={errorOf('legalAct')} onChange={(event) => change({ legalAct: event.target.value })} />
      <DateField fieldId={idOf('effectiveOn')} label={T.effectiveOn} required help={T.effectiveOnHelp} value={draft.effectiveOn} error={errorOf('effectiveOn')} onValueChange={(effectiveOn) => change({ effectiveOn })} />
      <TextAreaField label={T.note} value={draft.note} max={SUCCESSION_NOTE_MAX} currentValue={draft.note} readOnly={submit.pending} onChange={(event) => change({ note: event.target.value })} />
    </FormSheet>
  );
}
