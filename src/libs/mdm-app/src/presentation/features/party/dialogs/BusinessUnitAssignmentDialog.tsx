import { hasProblemCode, problemFrom, type BusinessUnit, type ExternalSystem, type PartyBusinessUnit, type PartyRole } from '@mdm/contracts';
import { DateField, ErrorSummary, InlineNotice, LoadError, LoadingBar, MasterDataSelect, MultiMasterDataField, SelectField, TextAreaField, formatCivilDate, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { mdmQueries } from '../../../../application/queries.ts';
import { useMdmSession } from '../../../../application/session-context.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import {
  ASSIGNMENT_FIELDS,
  assignableInstances,
  assignableSystems,
  assignableUnits,
  draftFromAssignment,
  emptyAssignmentDraft,
  isAssignmentDraftDirty,
  isKeptWithWarning,
  toAssignRequest,
  toChangeRequest,
  validateAssignmentDraft,
  type AssignmentDraft,
  type AssignmentField,
  type SystemChoice,
} from '../../../../domain/business-unit-assignment.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../../common/problem-text.ts';
import { BUSINESS_UNITS_PATH, EXTERNAL_SYSTEMS_PATH } from '../../../mdm-roots.ts';
import { BUSINESS_UNIT_DIALOG_TEXTS as T, assignmentFieldMessage } from '../business-unit-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

/** D-MDM-20 (asignar, también al volver a asignar con un borrador precargado, BU-UC-10) o D-MDM-21 (editar). */
export type BusinessUnitDialogMode =
  | { readonly kind: 'assign'; readonly role: PartyRole; readonly initial: AssignmentDraft | null }
  | { readonly kind: 'edit'; readonly role: PartyRole; readonly assignment: PartyBusinessUnit };

type Errors = Partial<Record<AssignmentField, string>>;

/** Códigos de negocio (`409`, `422`) que van en su campo; el resto, en el aviso del formulario (UX-MDM-001 §6.1). */
const FIELD_OF_CODE = [
  ['party_business_unit.business_unit_unknown', 'businessUnitCode'],
  ['party_business_unit.business_unit_inactive', 'businessUnitCode'],
  ['party_business_unit.overlap', 'businessUnitCode'],
  ['party_business_unit.validity_outside_role', 'validTo'],
  ['party_business_unit.system_unknown', 'systems'],
  ['party_business_unit.system_inactive', 'systems'],
  ['party_business_unit.system_not_assignable', 'systems'],
  ['party_business_unit.system_instance_unknown', 'systems'],
  ['party_business_unit.system_instance_inactive', 'systems'],
  ['party_business_unit.system_duplicate', 'systems'],
] as const;

/** Campo del cuerpo (`errors` de `validation.failed`) → campo del formulario. */
function formFieldOf(field: string, editing: boolean): AssignmentField | null {
  if (field === 'businessUnitCode' || field === 'validFrom' || field === 'validTo' || field === 'observations') return field;
  if (field === 'removedOn') return 'changeDate';
  if (field === 'systems' || field.startsWith('systems[')) return editing && field.endsWith('.addedOn') ? 'changeDate' : 'systems';
  return null;
}

function rejectionErrors(error: unknown, editing: boolean): Errors | null {
  const business = FIELD_OF_CODE.find(([code]) => hasProblemCode(error, code));
  if (business !== undefined) return { [business[1]]: problemSentence(error) };
  if (hasProblemCode(error, 'party_business_unit.system_date_outside_assignment')) return { [editing ? 'changeDate' : 'systems']: problemSentence(error) };
  const problem = problemFrom(error);
  if (problem?.code !== 'validation.failed') return null;
  const [field] = Object.keys(problem.errors);
  const target = field === undefined ? null : formFieldOf(field, editing);
  return target === null ? null : { [target]: problemSentence(error) };
}

interface Catalogs {
  readonly units: readonly BusinessUnit[];
  readonly systems: readonly ExternalSystem[];
}

/** Nombre de un sistema en el selector: sigla, nombre y si es de la suite o del grupo (agrupados en ese orden). */
function systemOptionName(system: ExternalSystem): string {
  const suffix = isKeptWithWarning(system) ? T.keptSuffix : system.origin === 'INTERNAL' ? T.suiteSuffix : T.groupSuffix;
  return `${system.code} · ${system.name} (${suffix})`;
}

/** Selección del campo múltiple → lista de sistemas, conservando la instancia ya elegida de cada uno. */
function withSelection(current: readonly SystemChoice[], codes: readonly string[]): readonly SystemChoice[] {
  return codes.map((code) => current.find((choice) => choice.systemCode === code) ?? { systemCode: code, systemInstanceCode: '' });
}

interface HeaderProps {
  readonly units: readonly BusinessUnit[];
  readonly noneActive: boolean;
  readonly canMaintain: boolean;
  readonly role: PartyRole;
  readonly draft: AssignmentDraft;
  readonly errors: Errors;
  readonly fieldId: (field: AssignmentField) => string;
  readonly onChange: (next: Partial<AssignmentDraft>, field: AssignmentField) => void;
}

/** Unidad y «Desde» del alta (D-MDM-20): al editar son de solo lectura. */
function AssignHeader({ units, noneActive, canMaintain, role, draft, errors, fieldId, onChange }: HeaderProps) {
  return (
    <>
      {noneActive && (
        <InlineNotice severity="info" actions={canMaintain ? <Link to={BUSINESS_UNITS_PATH}>{T.goToUnits}</Link> : undefined}>
          {T.noUnits}
        </InlineNotice>
      )}
      <MasterDataSelect
        fieldId={fieldId('businessUnitCode')}
        label={T.unit}
        required
        options={units.map((unit) => ({ id: unit.code, name: unit.name }))}
        value={draft.businessUnitCode}
        help={T.unitHelp}
        error={errors.businessUnitCode}
        onValueChange={(businessUnitCode) => onChange({ businessUnitCode }, 'businessUnitCode')}
      />
      <DateField
        fieldId={fieldId('validFrom')}
        label={T.validFrom}
        required
        min={role.validFrom}
        help={T.validFromHelp(role.validFrom)}
        value={draft.validFrom}
        error={errors.validFrom}
        onValueChange={(validFrom) => onChange({ validFrom }, 'validFrom')}
      />
    </>
  );
}

interface FormProps extends PartyDialogProps, Catalogs {
  readonly mode: BusinessUnitDialogMode;
}

/**
 * D-MDM-20 «Asignar unidad de negocio» y D-MDM-21 «Editar unidad de negocio» (PROP-MDM-006 §9.2): unidad (activas sin
 * vigencia solapada), «Desde» y «Hasta» dentro de la vigencia del rol, sistemas de la suite o del grupo con su instancia
 * opcional y observaciones. Al editar, la unidad y el «Desde» son de solo lectura y una fecha rige las altas y bajas de
 * sistemas. `If-Match` con la versión de la Party con la que se abrió: `412` con D-MDM-14; `409` y `422` en su campo.
 */
function AssignmentForm({ party, cache, onClose, mode, units, systems }: FormProps) {
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const today = useToday();
  const editing = mode.kind === 'edit' ? mode.assignment : null;
  const [initial] = useState<AssignmentDraft>(() => (mode.kind === 'edit' ? draftFromAssignment(mode.assignment, today) : (mode.initial ?? emptyAssignmentDraft(mode.role, today))));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const rules = { role: mode.role, others: party.businessUnits, editing };
  const keep = editing === null ? [] : editing.systems.filter((system) => system.status === 'InUse').map((system) => system.systemCode);
  const systemOptions = assignableSystems(systems, keep);
  const span = { validFrom: draft.validFrom, validTo: draft.validTo === '' ? null : draft.validTo };
  const unitOptions = assignableUnits(units, rules, span);
  const unitChoices = [...unitOptions, ...units.filter((unit) => unit.code === draft.businessUnitCode && !unitOptions.includes(unit))];
  const unitName = (code: string) => units.find((unit) => unit.code === code)?.name ?? code;

  function localErrors(): Errors {
    const issues = validateAssignmentDraft(draft, rules);
    return Object.fromEntries(
      ASSIGNMENT_FIELDS.flatMap((field) => {
        const issue = issues[field];
        return issue === undefined ? [] : [[field, assignmentFieldMessage(field, issue)]];
      }),
    );
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors();
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() =>
      editing === null ? gateway.assignBusinessUnit(party.id, toAssignRequest(draft), loaded.version) : gateway.changeBusinessUnitAssignment(party.id, editing.id, toChangeRequest(draft), loaded.version),
    );
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: editing === null ? T.assigned(unitName(draft.businessUnitCode)) : T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error, editing !== null);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(editing === null ? 'BU-03' : 'BU-04', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<AssignmentDraft>, field: AssignmentField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field)));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    if ((await loaded.reload()) === null) return;
    if (!keepDraft) setDraft(initial);
    submit.dismiss();
  }

  const id = (field: AssignmentField) => `${formId}-${field}`;
  const summary = ASSIGNMENT_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });
  const withInstances = draft.systems.flatMap((choice) => {
    const system = systems.find((item) => item.code === choice.systemCode);
    return system === undefined || system.instances.length === 0 ? [] : [{ choice, system }];
  });
  const kept = draft.systems.filter((choice) => keep.includes(choice.systemCode) && isKeptWithWarning(systems.find((item) => item.code === choice.systemCode)));

  return (
    <FormSheet
      title={editing === null ? T.assignTitle : T.editTitle(editing.businessUnitName)}
      formId={formId}
      submitLabel={editing === null ? T.assignSubmit : T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isAssignmentDraftDirty(initial, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            conflictText={T.conflict}
            context={{ partyStatus: party.status, notFoundSubject: 'el socio de negocio' }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <p className="text-body-large text-on-surface">{T.intro(party.legalName, mode.role.validFrom)}</p>
      {editing === null ? (
        <AssignHeader
          units={unitChoices}
          noneActive={unitOptions.length === 0 && draft.businessUnitCode === ''}
          canMaintain={session.can('businessUnit.maintain')}
          role={mode.role}
          draft={draft}
          errors={errors}
          fieldId={id}
          onChange={change}
        />
      ) : (
        <dl className="flex flex-col gap-1 text-body-large">
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-on-surface-variant">{T.unitFixed}</dt>
            <dd>{`${editing.businessUnitName} (${editing.businessUnitCode})`}</dd>
          </div>
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-on-surface-variant">{T.validFrom}</dt>
            <dd className="tabular-nums">{formatCivilDate(editing.validFrom)}</dd>
          </div>
        </dl>
      )}
      <DateField
        fieldId={id('validTo')}
        label={T.validTo}
        required={mode.role.validTo !== null}
        help={mode.role.validTo === null ? T.validToHelp : T.validToRequiredHelp(mode.role.validTo)}
        value={draft.validTo}
        error={errors.validTo}
        onValueChange={(validTo) => change({ validTo }, 'validTo')}
      />
      {systemOptions.length === 0 && (
        <InlineNotice severity="info" actions={session.can('externalSystem.maintain') ? <Link to={EXTERNAL_SYSTEMS_PATH}>{T.goToSystems}</Link> : undefined}>
          {T.noAssignableSystems}
        </InlineNotice>
      )}
      <MultiMasterDataField
        fieldId={id('systems')}
        label={T.systems}
        options={systemOptions.map((system) => ({ id: system.code, name: systemOptionName(system) }))}
        selection={draft.systems.map((choice) => choice.systemCode)}
        help={T.systemsHelp}
        emptyText={T.noSystems}
        error={errors.systems}
        onValueChange={(codes) => change({ systems: withSelection(draft.systems, codes) }, 'systems')}
      />
      {/* Las instancias aparecen al elegir un sistema que las declara, y se anuncian (WCAG 4.1.3). */}
      <div aria-live="polite" className="flex flex-col gap-4 empty:hidden">
        {withInstances.map(({ choice, system }) => (
          <SelectField
            key={system.code}
            label={T.instance(system.code)}
            options={[{ id: '', name: T.noInstance }, ...assignableInstances(system, choice.systemInstanceCode).map((instance) => ({ id: instance.code, name: `${instance.code} · ${instance.name}` }))]}
            value={choice.systemInstanceCode}
            onChange={(event) =>
              change({ systems: draft.systems.map((item) => (item.systemCode === system.code ? { ...item, systemInstanceCode: event.target.value } : item)) }, 'systems')
            }
          />
        ))}
        {kept.map((choice) => (
          <InlineNotice key={choice.systemCode} severity="warning">
            {T.keptSystem(choice.systemCode)}
          </InlineNotice>
        ))}
      </div>
      {editing !== null && (
        <DateField
          fieldId={id('changeDate')}
          label={T.changeDate}
          required
          help={T.changeDateHelp}
          value={draft.changeDate}
          error={errors.changeDate}
          onValueChange={(changeDate) => change({ changeDate }, 'changeDate')}
        />
      )}
      <TextAreaField
        fieldId={id('observations')}
        label={T.observations}
        value={draft.observations}
        max={500}
        currentValue={draft.observations}
        readOnly={submit.pending}
        error={errors.observations}
        onChange={(event) => change({ observations: event.target.value }, 'observations')}
      />
    </FormSheet>
  );
}

/** Carga el catálogo de unidades (C-27) y el de sistemas (C-09) antes de abrir el formulario. */
export function BusinessUnitAssignmentDialog(props: PartyDialogProps & { readonly mode: BusinessUnitDialogMode }) {
  const gateway = useMdmGateway();
  const units = useQuery(mdmQueries.businessUnits(gateway));
  const systems = useQuery(mdmQueries.externalSystems(gateway));
  if (units.data !== undefined && systems.data !== undefined) return <AssignmentForm {...props} units={units.data.items} systems={systems.data.items} />;
  const failed = units.isError ? units : systems.isError ? systems : null;
  return (
    <FormSheet
      title={props.mode.kind === 'edit' ? T.editTitle(props.mode.assignment.businessUnitName) : T.assignTitle}
      formId="mdm-unidad-negocio-cargando"
      submitLabel={props.mode.kind === 'edit' ? T.save : T.assignSubmit}
      onSubmit={(event) => event.preventDefault()}
      pending={false}
      disabled
      dirty={false}
      onClose={props.onClose}
    >
      {failed === null ? <LoadingBar subject={T.loading} /> : <LoadError subject={T.loading} error={failed.error} onRetry={() => void failed.refetch()} />}
    </FormSheet>
  );
}
