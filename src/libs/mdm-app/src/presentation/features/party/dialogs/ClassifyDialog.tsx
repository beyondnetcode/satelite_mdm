import { hasProblemCode, type ClassificationScheme } from '@mdm/contracts';
import { DateField, ErrorSummary, InlineNotice, LoadError, LoadingBar, SelectField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { mdmQueries } from '../../../../application/queries.ts';
import { useToday } from '../../../../application/tenant-region.ts';
import {
  CLASSIFICATION_FIELDS,
  classificationNames,
  replacedBy,
  toClassifyRequest,
  validateClassification,
  type ClassificationDraft,
  type ClassificationField,
} from '../../../../domain/classification-form.ts';
import { type FieldIssue } from '../../../../domain/field-rules.ts';
import { FormSheet } from '../../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { fieldMessage } from '../../../common/field-messages.ts';
import { logProblem, problemSentence } from '../../../common/problem-text.ts';
import { CLASSIFICATION_TEXTS as T } from '../classification-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

type Errors = Partial<Record<ClassificationField, string>>;

function messageOf(field: ClassificationField, issue: FieldIssue): string {
  if (field === 'schemeCode') return T.schemeRequired;
  return field === 'value' ? T.valueRequired : fieldMessage('date', issue);
}

function localErrors(draft: ClassificationDraft): Errors {
  const issues = validateClassification(draft);
  return Object.fromEntries(
    CLASSIFICATION_FIELDS.flatMap((field) => {
      const issue = issues[field];
      return issue === undefined ? [] : [[field, messageOf(field, issue)]];
    }),
  );
}

/** Rechazo del servidor en su campo; `null` si va en el aviso del formulario. */
function rejectionErrors(error: unknown): Errors | null {
  if (hasProblemCode(error, 'party.classification.scheme_unknown')) return { schemeCode: problemSentence(error) };
  if (hasProblemCode(error, 'party.classification.value_unknown')) return { value: problemSentence(error) };
  return hasProblemCode(error, 'party.classification.overlap') ? { validFrom: problemSentence(error) } : null;
}

/** «Clasificar» (P-30, D-074): tipo, valor del catálogo y desde cuándo. Si ya hay una de ese tipo, avisa de que la reemplaza. */
function ClassifyForm({ party, cache, onClose, schemes }: PartyDialogProps & { readonly schemes: readonly ClassificationScheme[] }) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(party.version, cache);
  const today = useToday();
  const [initial] = useState<ClassificationDraft>(() => ({ schemeCode: '', value: '', validFrom: today }));
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const saved = useRef(false);
  const values = schemes.find((scheme) => scheme.code === draft.schemeCode)?.values.filter((value) => value.isActive) ?? [];
  const replaced = replacedBy(draft, party.classifications, today);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const found = localErrors(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => gateway.classifyParty(party.id, toClassifyRequest(draft, replaced !== null), loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.saved });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = rejectionErrors(outcome.error);
    if (mapped !== null) {
      setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem('P-30', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  function change(next: Partial<ClassificationDraft>, field: ClassificationField): void {
    setDraft((previous) => ({ ...previous, ...next }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  async function reload(keepDraft: boolean): Promise<void> {
    if ((await loaded.reload()) === null) return;
    if (!keepDraft) setDraft(initial);
    submit.dismiss();
  }

  const id = (field: ClassificationField) => `${formId}-${field}`;
  const summary = CLASSIFICATION_FIELDS.flatMap((field) => {
    const message = errors[field];
    return message === undefined ? [] : [{ fieldId: id(field), message }];
  });

  return (
    <FormSheet
      title={T.dialogTitle}
      formId={formId}
      submitLabel={T.submit}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={CLASSIFICATION_FIELDS.some((key) => initial[key] !== draft[key])}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload(true)} onDiscard={() => void reload(false)} reloading={loaded.reloading} />
          <ErrorSummary errors={submit.state.kind === 'invalid' ? summary : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <SelectField
        fieldId={id('schemeCode')}
        data-autofocus=""
        label={T.scheme}
        required
        options={schemes.filter((scheme) => scheme.isActive).map((scheme) => ({ id: scheme.code, name: scheme.name }))}
        value={draft.schemeCode}
        error={errors.schemeCode}
        onChange={(event) => change({ schemeCode: event.target.value, value: '' }, 'schemeCode')}
      />
      <SelectField
        fieldId={id('value')}
        label={T.value}
        required
        options={values.map((value) => ({ id: value.code, name: value.name }))}
        value={draft.value}
        error={errors.value}
        onChange={(event) => change({ value: event.target.value }, 'value')}
      />
      <DateField fieldId={id('validFrom')} label={T.from} help={T.fromHelp} value={draft.validFrom} error={errors.validFrom} onValueChange={(value) => change({ validFrom: value }, 'validFrom')} />
      <div aria-live="polite">{replaced !== null && <InlineNotice severity="info">{T.replaces(classificationNames(replaced, schemes).value)}</InlineNotice>}</div>
    </FormSheet>
  );
}

/** Carga el catálogo (C-37) antes de abrir el formulario. */
export function ClassifyDialog(props: PartyDialogProps) {
  const gateway = useMdmGateway();
  const schemes = useQuery(mdmQueries.classificationSchemes(gateway));
  if (schemes.data !== undefined && schemes.data !== null) return <ClassifyForm {...props} schemes={schemes.data} />;
  return (
    <FormSheet title={T.dialogTitle} formId="mdm-clasificar-cargando" submitLabel={T.submit} onSubmit={(event) => event.preventDefault()} pending={false} disabled dirty={false} onClose={props.onClose}>
      {schemes.isError ? <LoadError subject={T.subject} error={schemes.error} onRetry={() => void schemes.refetch()} /> : <LoadingBar subject={T.subject} />}
    </FormSheet>
  );
}
