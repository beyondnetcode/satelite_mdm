import { problemFrom, type LogisticsCatalogItem, type WriteResult } from '@mdm/contracts';
import { Button, InlineNotice, ModalDialog, useSnackbar } from '@suite/ui';
import { useState, useTransition } from 'react';
import { logProblem } from '../../common/problem-text.ts';
import { TOGGLE_TEXTS as T } from './catalog-texts.ts';

interface Failure {
  readonly code: string;
  readonly name: string;
  readonly reason: string;
}

/** Por qué un elemento elegido no se activó: el resumen lo dice por elemento (US-CEX-027). */
function reasonOf(error: unknown): string {
  const problem = problemFrom(error);
  if (problem?.code === 'logistics.regime_inactive') return T.failedRegime;
  if (problem?.code === 'logistics.dangerous_goods_class_inactive') return T.failedClassInactive;
  if (problem?.status === 412) return T.failedChanged;
  if (problem?.code === 'logistics.already_active') return T.failedAlready;
  if (problem?.status === 403) return T.failedForbidden;
  return T.failedOther;
}

interface Props<T extends LogisticsCatalogItem> {
  readonly items: readonly T[];
  /** `OT-05` o `RG-05`. */
  readonly operation: string;
  /** Activa uno, con la versión que tenía al abrir. */
  readonly activate: (item: T) => Promise<WriteResult>;
  readonly afterWrite: () => Promise<void>;
  /** Cuerpo de D-CEX-08 con los datos propios del catálogo; por omisión, el de §6.3. */
  readonly body?: string;
  /** Motivo propio del catálogo para un rechazo (p. ej. el régimen de cada tipo, D-1062); `null`, el genérico. */
  readonly explain?: (item: T, error: unknown) => string | null;
  readonly onClose: () => void;
}

type Phase = { readonly kind: 'confirm' } | { readonly kind: 'summary'; readonly done: number; readonly failures: readonly Failure[] };

/**
 * D-CEX-08 «Validar y activar sembrados» (US-CEX-027): confirma la lista elegida y activa cada uno con su versión, uno
 * tras otro; validar es la primera activación, sin operación propia. Si todos pasan, se cierra con el aviso de éxito;
 * si alguno no, el diálogo resume cuáles quedaron pendientes y por qué (`409` del régimen, `412`, `403`).
 */
export function ValidateSeededDialog<T extends LogisticsCatalogItem>({ items, operation, activate, afterWrite, body = T.validateManyBody, explain, onClose }: Props<T>) {
  const snackbar = useSnackbar();
  const [phase, setPhase] = useState<Phase>({ kind: 'confirm' });
  const [pending, startTransition] = useTransition();

  function run(): void {
    startTransition(async () => {
      let done = 0;
      const failures: Failure[] = [];
      for (const item of items) {
        try {
          await activate(item);
          done += 1;
        } catch (error: unknown) {
          logProblem(operation, error);
          failures.push({ code: item.code, name: item.name, reason: explain?.(item, error) ?? reasonOf(error) });
        }
      }
      await afterWrite();
      if (failures.length === 0) {
        snackbar.show({ text: T.validated(done) });
        onClose();
        return;
      }
      startTransition(() => setPhase({ kind: 'summary', done, failures }));
    });
  }

  if (phase.kind === 'summary') {
    return (
      <ModalDialog open title={T.validateTitle(items.length)} onClose={onClose} actions={<Button variant="filled" data-autofocus="" onClick={onClose}>{T.validateClose}</Button>}>
        <InlineNotice severity="warning" announce title={T.validateSummary(phase.done, items.length)}>
          <ul className="list-disc ps-5">
            {phase.failures.map((failure) => (
              <li key={failure.code}>
                <span translate="no">{failure.code}</span> ({failure.name}): {failure.reason}
              </li>
            ))}
          </ul>
        </InlineNotice>
      </ModalDialog>
    );
  }

  return (
    <ModalDialog
      open
      title={T.validateTitle(items.length)}
      closable={!pending}
      onClose={() => {
        if (!pending) onClose();
      }}
      actions={
        <>
          <Button data-autofocus="" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button variant="filled" aria-disabled={pending ? true : undefined} aria-busy={pending} onClick={() => {
              if (!pending) run();
            }}>
            {pending ? `${T.validateConfirm}…` : T.validateConfirm}
          </Button>
        </>
      }
    >
      <p>{body}</p>
      <ul className="list-disc ps-5 text-body-medium">
        {items.map((item) => (
          <li key={item.code}>
            <span translate="no">{item.code}</span> · {item.name}
          </li>
        ))}
      </ul>
    </ModalDialog>
  );
}
