import { problemFrom, type BusinessUnit, type Service, type UsageKind } from '@mdm/contracts';
import { DateField, InlineNotice, LoadError, LoadingBar, SelectField, formatCivilDate, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { mdmQueries } from '../../../../application/queries.ts';
import type { ServiceCache } from '../../../../application/service-queries.ts';
import { useServiceGateway } from '../../../../application/service-queries.ts';
import { limaToday } from '../../../../domain/field-rules.ts';
import {
  companyChoices,
  emptyAssignmentDraft,
  proposedValidFrom,
  validateAssignmentDraft,
  type AssignmentDraft,
  type AssignmentField,
  type AssignmentIssue,
} from '../../../../domain/usage-assignment.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { logProblem } from '../../../common/problem-text.ts';
import { ServiceWriteNotice } from '../ServiceWriteNotice.tsx';
import { ASSIGNMENT_DIALOG_TEXTS as T, USAGE_LABEL } from '../texts.ts';

interface Props {
  readonly service: Service;
  readonly usageKind: UsageKind;
  readonly cache: ServiceCache;
  readonly onClose: () => void;
}

const date = (value: string) => formatCivilDate(value);

/** Mensaje de un campo: qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function assignmentFieldMessage(field: AssignmentField, issue: AssignmentIssue): string {
  switch (issue.kind) {
    case 'required':
      if (field === 'businessUnitCode') return 'Elige la unidad de negocio.';
      if (field === 'company') return 'Elige la empresa del grupo.';
      return 'Escribe la fecha de inicio.';
    case 'date_invalid':
      return 'Escribe una fecha válida, con el formato dd/mm/aaaa.';
    case 'before_from':
      return 'La fecha de fin no puede ser anterior a la de inicio.';
    case 'outside_unit':
      return issue.to === null
        ? `La unidad está asignada a la empresa desde el ${date(issue.from)}: elige una fecha desde ese día.`
        : `La unidad está asignada a la empresa del ${date(issue.from)} al ${date(issue.to)}: elige una fecha dentro de ese periodo.`;
  }
}

/** Un `400` `validation.failed` del servidor en su campo, si es uno del formulario. */
function serverField(error: unknown): { readonly field: AssignmentField; readonly message: string } | null {
  const problem = problemFrom(error);
  if (problem?.code !== 'validation.failed') return null;
  const [path] = Object.keys(problem.errors);
  if (path === 'validTo') return { field: 'validTo', message: assignmentFieldMessage('validTo', { kind: 'before_from' }) };
  if (path === 'validFrom') return { field: 'validFrom', message: assignmentFieldMessage('validFrom', { kind: 'date_invalid' }) };
  return null;
}

interface FormProps extends Props {
  readonly units: readonly BusinessUnit[];
}

/** Empresas que tienen asignada la unidad (BU-06 por la unidad, su filtro mínimo): solo se pide con una unidad elegida. */
function useCompanyChoices(businessUnitCode: string, today: string) {
  const { gateway, role } = useServiceGateway();
  const query = useQuery({
    ...mdmQueries.businessUnitAssignments(gateway, role, {
      partyId: null,
      businessUnitCode: businessUnitCode === '' ? null : businessUnitCode,
      systemCode: null,
      systemInstanceCode: null,
      status: 'all',
      effectiveOnly: false,
      asOf: null,
      limit: 200,
      cursor: null,
    }),
    enabled: businessUnitCode !== '',
  });
  const choices = query.data === undefined ? [] : companyChoices(query.data.items, today);
  return { query, choices };
}

/** Estado de la carga de las empresas de la unidad: cargando, error o ninguna. */
function CompanyNotices({ businessUnitCode, query, count }: { readonly businessUnitCode: string; readonly query: ReturnType<typeof useCompanyChoices>['query']; readonly count: number }) {
  if (businessUnitCode === '') return null;
  if (query.isError) return <LoadError subject={T.companyLoading} error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending) return <LoadingBar subject={T.companyLoading} />;
  return count === 0 ? <InlineNotice severity="warning" title={T.noCompanies} /> : null;
}

function AssignmentForm({ service, usageKind, cache, onClose, units }: FormProps) {
  const { gateway } = useServiceGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const today = limaToday();
  const [draft, setDraft] = useState<AssignmentDraft>(() => emptyAssignmentDraft(today));
  const [errors, setErrors] = useState<Partial<Record<AssignmentField, string>>>({});
  const saved = useRef(false);
  const { query: companies, choices } = useCompanyChoices(draft.businessUnitCode, today);
  const unitName = units.find((unit) => unit.code === draft.businessUnitCode)?.name ?? draft.businessUnitCode;
  const choice = choices.find((item) => item.id === draft.companyId);

  const change = (next: Partial<AssignmentDraft>, cleared: readonly AssignmentField[]): void => {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => !cleared.some((field) => field === key))));
  };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = Object.fromEntries(validateAssignmentDraft(draft, choice).map(({ field, issue }) => [field, assignmentFieldMessage(field, issue)]));
    setErrors(found);
    if (Object.keys(found).length > 0 || choice === undefined) return { kind: 'invalid' };
    const request = {
      partyId: choice.partyId,
      businessUnitCode: draft.businessUnitCode,
      validFrom: draft.validFrom,
      validTo: draft.validTo === '' ? null : draft.validTo,
    };
    const outcome = await cache.write(() => gateway.addServiceUsageAssignment(service.id, usageKind, request, service.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      snackbar.show({ text: T.added(choice.partyCode, unitName) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const located = serverField(outcome.error);
    if (located !== null) {
      setErrors({ [located.field]: located.message });
      return { kind: 'invalid' };
    }
    logProblem('S-26', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  return (
    <FormSheet
      title={T.addTitle(USAGE_LABEL[usageKind])}
      formId={formId}
      submitLabel={T.addConfirm}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={draft.businessUnitCode !== '' || draft.validTo !== ''}
      onClose={onClose}
      notices={<ServiceWriteNotice state={submit.state} onReload={() => void cache.refresh()} />}
    >
      <SelectField
        fieldId={`${formId}-businessUnitCode`}
        label={T.unit}
        help={T.unitHelp}
        required
        data-autofocus=""
        options={units.map((unit) => ({ id: unit.code, name: `${unit.name} (${unit.code})` }))}
        value={draft.businessUnitCode}
        error={errors.businessUnitCode}
        disabled={submit.pending}
        onChange={(event) => change({ businessUnitCode: event.target.value, companyId: '', validFrom: today }, ['businessUnitCode', 'company', 'validFrom'])}
      />
      <CompanyNotices businessUnitCode={draft.businessUnitCode} query={companies} count={choices.length} />
      <SelectField
        fieldId={`${formId}-company`}
        label={T.company}
        help={draft.businessUnitCode === '' ? T.companyPending : T.companyHelp}
        required
        options={choices.map((item) => ({ id: item.id, name: T.companyOption(item.partyLegalName, item.partyCode, date(item.validFrom), item.validTo === null ? null : date(item.validTo)) }))}
        value={draft.companyId}
        error={errors.company}
        disabled={submit.pending || choices.length === 0}
        onChange={(event) => {
          const next = choices.find((item) => item.id === event.target.value);
          change({ companyId: event.target.value, ...(next === undefined ? {} : { validFrom: proposedValidFrom(next, today) }) }, ['company', 'validFrom']);
        }}
      />
      <DateField
        fieldId={`${formId}-validFrom`}
        label={T.validFrom}
        help={T.validFromHelp}
        required
        min={choice?.validFrom}
        value={draft.validFrom}
        error={errors.validFrom}
        onValueChange={(value) => change({ validFrom: value }, ['validFrom', 'validTo'])}
      />
      <DateField
        fieldId={`${formId}-validTo`}
        label={T.validTo}
        help={T.validToHelp}
        min={draft.validFrom === '' ? undefined : draft.validFrom}
        value={draft.validTo}
        error={errors.validTo}
        onValueChange={(value) => change({ validTo: value }, ['validTo'])}
      />
    </FormSheet>
  );
}

/**
 * «Asociar empresa y unidad» (S-26, API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1.1): unidad de negocio del catálogo → empresa
 * del grupo que la tiene asignada (BU-06 por la unidad, su filtro mínimo) → «Desde» dentro de esa asignación → «Hasta»
 * opcional. Sin sedes: S-26 no las admite; la sede de la asociación espera la decisión de G-1256 (G-1827). Escribe con la
 * versión del servicio que se pinta: un `412` recarga la ficha y avisa, sin reintentar; un `422` o `409` se explican en el
 * aviso del formulario. Carga el catálogo de unidades antes de abrir el formulario.
 */
export function AssignmentSheet(props: Props) {
  const { gateway } = useServiceGateway();
  const formId = useId();
  const catalog = useQuery(mdmQueries.businessUnits(gateway));
  if (catalog.data !== undefined) {
    const units = catalog.data.items.filter((unit) => unit.isActive).toSorted((a, b) => a.name.localeCompare(b.name, 'es'));
    return <AssignmentForm {...props} units={units} />;
  }
  return (
    <FormSheet title={T.addTitle(USAGE_LABEL[props.usageKind])} formId={`${formId}-carga`} submitLabel={T.addConfirm} onSubmit={(event) => event.preventDefault()} pending={false} disabled dirty={false} onClose={props.onClose}>
      {catalog.isError ? <LoadError subject={T.catalogLoading} error={catalog.error} onRetry={() => void catalog.refetch()} /> : <LoadingBar subject={T.catalogLoading} />}
    </FormSheet>
  );
}
