import type { LogisticsCatalogItem, WriteResult } from '@mdm/contracts';
import { InlineNotice, TextAreaField, useSnackbar } from '@suite/ui';
import { useRef, useState, type ReactNode } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedCatalogItem } from '../../../application/logistics-queries.ts';
import { isPendingValidation, type CatalogToggle } from '../../../domain/logistics-catalog.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, type ProblemContext } from '../../common/problem-text.ts';
import { TOGGLE_TEXTS as T } from './catalog-texts.ts';

/** Largo máximo del motivo de una desactivación (API-MDM-005 §3.7 y §3.8). */
const REASON_MAX = 500;

/** Avisos de éxito de activar, reactivar y desactivar (§6.4). */
export interface DoneTexts {
  readonly activated: (code: string) => string;
  readonly reactivated: (code: string) => string;
  readonly deactivated: (name: string) => string;
}

/** Un rechazo que la pantalla explica con lo que tiene cargado (régimen inactivo, régimen en uso). */
export interface ExplainedRejection {
  readonly title: string;
  readonly hint?: string;
  readonly action?: ReactNode;
}

interface Props<T extends LogisticsCatalogItem> {
  readonly item: T;
  readonly action: CatalogToggle;
  /** `OT-05`, `RG-06`…: para el registro de errores. */
  readonly operation: string;
  /** La escritura con la versión cargada y, al desactivar con `reason`, el motivo (`null` si no se escribió). */
  readonly perform: (version: number, reason: string | null) => Promise<WriteResult>;
  /** Lee el registro de nuevo («Recargar y revisar»). */
  readonly read: () => Promise<T | null>;
  readonly afterWrite: () => Promise<void>;
  /** Línea propia del catálogo en D-CEX-07 (§6.3). */
  readonly deactivateLine: string;
  /** Línea propia del catálogo al activar (US-CEX-002: «SIL lo ofrecerá cuando tenga sus capacidades registradas»). */
  readonly activateLine?: string;
  /** Solo en la primera activación: lo que queda fijo desde ella (US-CEX-013: «Refrigerado» o los pies). */
  readonly firstActivationLine?: string;
  /** Aviso que no impide desactivar (US-CEX-013: «No quedará ningún tipo refrigerado activo.»). */
  readonly deactivateWarning?: string | null;
  /** Explica un rechazo concreto con datos de la pantalla; `null`, el aviso genérico. */
  readonly explain?: (error: unknown) => ExplainedRejection | null;
  readonly notFoundSubject: NonNullable<ProblemContext['notFoundSubject']>;
  /** Avisos de éxito propios (p. ej. en femenino); por omisión, los comunes de §6.4. */
  readonly doneTexts?: DoneTexts;
  /** Motivo opcional al desactivar, solo donde el contrato lo recibe (DG-05 y DD-06 de las clases IMO). */
  readonly reason?: { readonly label: string; readonly help: string };
  /** Tras desactivar: el aviso ofrece «Deshacer» con la versión nueva (US-CEX-004). */
  readonly onDeactivated: (result: WriteResult) => void;
  readonly onClose: () => void;
}

function copyOf(item: LogisticsCatalogItem, action: CatalogToggle, done: DoneTexts = T) {
  switch (action) {
    case 'activate':
      return { title: T.activateTitle(item.code), confirm: T.activateConfirm, done: done.activated(item.code) };
    case 'reactivate':
      return { title: T.reactivateTitle(item.name), confirm: T.reactivateConfirm, done: done.reactivated(item.code) };
    case 'deactivate':
      return { title: T.deactivateTitle(item.name), confirm: T.deactivateConfirm, done: done.deactivated(item.name) };
  }
}

interface BodyLines {
  readonly deactivateLine: string;
  readonly activateLine: string | undefined;
  readonly firstActivationLine: string | undefined;
  readonly deactivateWarning: string | null | undefined;
}

/** Cuerpo de D-CEX-04 y D-CEX-07 (§6.3): el efecto común y las líneas propias del catálogo. */
function ToggleBody({ item, action, lines }: { readonly item: LogisticsCatalogItem; readonly action: CatalogToggle; readonly lines: BodyLines }) {
  const heading = (
    <p className="text-body-large text-on-surface">
      {item.name} (<span translate="no">{item.code}</span>)
    </p>
  );
  if (action === 'deactivate') {
    return (
      <>
        {heading}
        <p>{T.deactivateBody}</p>
        <p>{lines.deactivateLine}</p>
        {typeof lines.deactivateWarning === 'string' && <InlineNotice severity="warning" title={lines.deactivateWarning} />}
        <p>{T.deactivateTail}</p>
      </>
    );
  }
  const first = action === 'activate';
  return (
    <>
      {heading}
      {first && <p>{T.activateBody}</p>}
      {first && isPendingValidation(item) && <p>{T.validateBody}</p>}
      {first && lines.firstActivationLine !== undefined && <p>{lines.firstActivationLine}</p>}
      {lines.activateLine !== undefined && <p>{lines.activateLine}</p>}
      {!first && <p>{T.reactivateBody}</p>}
    </>
  );
}

/**
 * D-CEX-04 «Activar» y D-CEX-07 «Desactivar» (US-CEX-004, 005 y 027): reversibles, tono primario y foco inicial en
 * «Cancelar». Envía la versión con la que se abrió; ante `412`, «Recargar y revisar»; ante `403` o un `409`, el aviso
 * sin cerrar. Activar un sembrado es validarlo, y el cuerpo lo dice.
 */
export function ToggleCatalogDialog<T extends LogisticsCatalogItem>(props: Props<T>) {
  const { item, action, operation, perform, read, afterWrite, deactivateLine, activateLine, firstActivationLine, deactivateWarning, explain, notFoundSubject, reason, doneTexts, onDeactivated, onClose } = props;
  const snackbar = useSnackbar();
  const loaded = useLoadedCatalogItem(item, read);
  const saved = useRef(false);
  const [motive, setMotive] = useState('');
  const copy = copyOf(item, action, doneTexts);
  const asksReason = action === 'deactivate' && reason !== undefined;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const written = motive.trim().slice(0, REASON_MAX);
    const outcome = await attemptWrite(() => perform(loaded.version, asksReason && written !== '' ? written : null));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await afterWrite();
      if (action === 'deactivate') onDeactivated(outcome.value);
      else snackbar.show({ text: copy.done });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(operation, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  const explained = submit.state.kind === 'failed' ? (explain?.(submit.state.error) ?? null) : null;

  return (
    <ConfirmDialog
      title={copy.title}
      confirmLabel={copy.confirm}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={
        explained === null ? (
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} conflictText={T.toggleConflict} context={{ notFoundSubject }} />
        ) : (
          <InlineNotice severity="error" announce title={explained.title} actions={explained.action}>
            {explained.hint}
          </InlineNotice>
        )
      }
    >
      <ToggleBody item={item} action={action} lines={{ deactivateLine, activateLine, firstActivationLine, deactivateWarning }} />
      {asksReason && (
        <TextAreaField label={reason.label} help={reason.help} value={motive} max={REASON_MAX} currentValue={motive} readOnly={submit.pending} onChange={(event) => setMotive(event.target.value)} />
      )}
    </ConfirmDialog>
  );
}
