import { hasProblemCode, type PartyRoleType, type RelationshipEnd, type RelationshipKind, type RelationshipKindImpact, type RelationshipKindImpactItem } from '@mdm/contracts';
import { Checkbox, ErrorSummary, InlineNotice, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedRelationshipKind, type RelationshipKindCache } from '../../../application/relationship-kind-writes.ts';
import { useToday } from '../../../application/tenant-region.ts';
import {
  draftFromKind,
  isRoleRuleDraftDirty,
  needsImpactCheck,
  toRoleRulesInput,
  toggleRole,
  validateRoleRuleDraft,
  type RoleRuleDraft,
  type RoleRuleIssues,
} from '../../../domain/relationship-kind-rules.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { RELATIONSHIP_KIND_TEXTS as P, ROLE_RULES_DIALOG_TEXTS as T } from './texts.ts';

const ENDS: readonly RelationshipEnd[] = ['from', 'to'];

/**
 * Tipos de rol que se ofrecen en un extremo: los activos que admiten organizaciones y, además, los que ya están en la regla
 * aunque estén desactivados (se pueden conservar o quitar, no añadir: `relationship_kind.role_type_inactive`).
 */
export function offeredRoleTypes(catalog: readonly PartyRoleType[], current: readonly string[]): readonly PartyRoleType[] {
  return catalog
    .filter((type) => current.includes(type.code) || (type.isActive && type.allowedPartyTypes.includes('ORGANIZATION')))
    .toSorted((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Nombres de los roles de un extremo, o «Cualquier organización». */
export function rolesText(codes: readonly string[], catalog: readonly PartyRoleType[]): string {
  if (codes.length === 0) return P.anyOrganization;
  return codes
    .map((code) => {
      const type = catalog.find((item) => item.code === code);
      if (type === undefined) return code;
      return type.isActive ? type.name : P.inactiveRole(type.name);
    })
    .join(', ');
}

/** Una línea por extremo; la relación que aún no empieza dice cuándo. */
function blockedLine(item: RelationshipKindImpactItem, { end, roles, today }: { readonly end: string; readonly roles: string; readonly today: string }): string {
  const line = T.blockedItem(item.legalName, end, roles);
  return item.validFrom !== null && item.validFrom > today ? `${line}${T.blockedUpcoming(item.validFrom)}` : line;
}

function BlockedNotice({ impact, catalog, kind }: { readonly impact: RelationshipKindImpact; readonly catalog: readonly PartyRoleType[]; readonly kind: RelationshipKind }) {
  const labels = { from: `${T.ends.from}, ${kind.fromLabel.toLowerCase()}`, to: `${T.ends.to}, ${kind.toLabel.toLowerCase()}` };
  const today = useToday();
  const others = impact.otherTenantsRelationshipCount ?? 0;
  return (
    <InlineNotice severity="error" announce title={T.blockedTitle(impact.affectedRelationshipCount ?? impact.affectedCount)}>
      <p>{T.blockedBody}</p>
      {impact.items.length > 0 && (
        <ul className="mt-2 list-disc ps-6">
          {impact.items.map((item) => (
            <li key={`${item.relationshipId}-${item.end}`}>{blockedLine(item, { end: labels[item.end], roles: rolesText(item.roleTypeCodes, catalog), today })}</li>
          ))}
        </ul>
      )}
      {impact.hasMore && <p className="mt-1">{T.blockedMore(impact.items.length)}</p>}
      {others > 0 && <p className="mt-1">{T.blockedOthers(others)}</p>}
    </InlineNotice>
  );
}

interface Props {
  readonly kind: RelationshipKind;
  /** C-02 con los desactivados: hace falta para nombrar un rol desactivado que sigue en la regla. */
  readonly catalog: readonly PartyRoleType[];
  readonly cache: RelationshipKindCache;
  readonly onClose: () => void;
}

/**
 * Edición de los roles admitidos por extremo de un tipo de relación (P-MDM-07, C-24, API-MDM-002 0.21.0 §3.9.1). Si el
 * cambio quita un rol, antes de guardar contrasta las relaciones vigentes y las que aún no empiezan (C-25): si alguna depende de él, lo explica con
 * la lista y no guarda (el servidor respondería `409` `relationship_kind.role_in_use`). `412` con «Recargar y revisar».
 */
export function RoleRulesDialog({ kind, catalog, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedRelationshipKind(kind, cache);
  const [base, setBase] = useState(kind);
  const [draft, setDraft] = useState<RoleRuleDraft>(() => draftFromKind(kind));
  const [errors, setErrors] = useState<RoleRuleIssues>({});
  const [blocked, setBlocked] = useState<RelationshipKindImpact | null>(null);
  const saved = useRef(false);

  async function showImpact(): Promise<boolean> {
    const impact = await cache.impact(kind.code, draft);
    setBlocked(impact.affectedCount > 0 ? impact : null);
    return impact.affectedCount > 0;
  }

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const issues = validateRoleRuleDraft(base, draft);
    setErrors(issues);
    if (Object.keys(issues).length > 0) return { kind: 'invalid' };
    try {
      if (needsImpactCheck(base, draft) && (await showImpact())) return { kind: 'idle' };
    } catch (error: unknown) {
      logProblem('C-25', error);
      return { kind: 'failed', error };
    }
    const outcome = await attemptWrite(() => gateway.changeRelationshipKindRoleRules(kind.code, toRoleRulesInput(draft), loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (hasProblemCode(outcome.error, 'relationship_kind.role_in_use')) {
      // Otra persona creó una relación entre el contraste y el envío: se vuelve a contrastar y se muestra.
      await showImpact().catch(() => false);
      return { kind: 'idle' };
    }
    logProblem('C-24', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function toggle(end: RelationshipEnd, code: string, checked: boolean): void {
    setDraft((previous) => toggleRole(previous, end, code, checked));
    setErrors((previous) => ({ ...previous, [end]: undefined }));
    setBlocked(null);
  }

  async function reload(keepDraft: boolean): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    setBase(fresh);
    if (!keepDraft) setDraft(draftFromKind(fresh));
    setBlocked(null);
    submit.dismiss();
  }

  const id = (end: RelationshipEnd) => `${formId}-${end}`;
  const summary = ENDS.flatMap((end) => (errors[end] === undefined ? [] : [{ fieldId: id(end), message: T.requiredError }]));
  const labels: Readonly<Record<RelationshipEnd, string>> = { from: base.fromLabel, to: base.toLabel };
  const required: Readonly<Record<RelationshipEnd, boolean>> = { from: base.fromRoleRequired, to: base.toRoleRequired };

  return (
    <FormSheet
      title={T.title(kind.name)}
      formId={formId}
      submitLabel={T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={isRoleRuleDraftDirty(base, draft)}
      onClose={onClose}
      notices={
        <>
          <WriteNotice
            state={submit.state}
            onReload={() => void reload(true)}
            onDiscard={() => void reload(false)}
            reloading={loaded.reloading}
            conflictText={T.conflict}
            context={{ notFoundSubject: 'el tipo de relación' }}
          />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
          {blocked !== null && <BlockedNotice impact={blocked} catalog={catalog} kind={base} />}
        </>
      }
    >
      <p className="text-body-large text-on-surface">{T.code(kind.code)}</p>
      {ENDS.map((end) => {
        const offered = offeredRoleTypes(catalog, base[end === 'from' ? 'fromRoleTypeCodes' : 'toRoleTypeCodes']);
        const errorId = `${id(end)}-error`;
        return (
          <fieldset key={end} aria-describedby={errors[end] === undefined ? `${id(end)}-help` : `${id(end)}-help ${errorId}`} className="flex flex-col">
            <legend className="pb-1 text-title-small text-on-surface">{T.endLegend(T.ends[end], labels[end])}</legend>
            <p id={`${id(end)}-help`} className="pb-1 text-body-small text-on-surface-variant">
              {required[end] ? T.requiredHelp : T.anyHelp}
            </p>
            {offered.length === 0 && <p className="text-body-medium text-on-surface-variant">{T.noRoles}</p>}
            {offered.map((type, index) => (
              <Checkbox
                key={type.code}
                {...(index === 0 ? { fieldId: id(end) } : {})}
                label={type.isActive ? type.name : P.inactiveRole(type.name)}
                description={type.code}
                checked={draft[end].includes(type.code)}
                readOnly={submit.pending}
                onChange={(checked) => toggle(end, type.code, checked)}
              />
            ))}
            {errors[end] !== undefined && (
              <p id={errorId} className="ps-8 text-body-small text-error">
                {T.requiredError}
              </p>
            )}
          </fieldset>
        );
      })}
    </FormSheet>
  );
}
