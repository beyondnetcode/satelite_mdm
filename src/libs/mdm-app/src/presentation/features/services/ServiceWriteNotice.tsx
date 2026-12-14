import { Button, InlineNotice } from '@suite/ui';
import type { ReactNode } from 'react';
import type { SubmitState } from '../../common/dialogs/use-submit-action.ts';
import { serviceProblemText } from './service-problems.ts';
import { DETAIL_TEXTS as T } from './texts.ts';

interface Props {
  readonly state: SubmitState;
  /** «Recargar»: la ficha ya se recargó con el `412`; vuelve a leerla a petición. */
  readonly onReload?: () => void;
  /** Detalle propio del error (p. ej. los requisitos de activación que faltan); `null` si no lo tiene. */
  readonly detail?: (error: unknown) => ReactNode;
}

/**
 * Aviso del último envío dentro de un diálogo o formulario del servicio (UI-MDM-003 §3): `412` con «Otra persona
 * cambió este servicio. Recarga para ver la versión actual» —la ficha ya se recargó y nunca se reintenta sola— o el
 * texto del error del contrato. Se anuncia (`role="alert"`): aparece tras una acción.
 */
export function ServiceWriteNotice({ state, onReload, detail }: Props) {
  if (state.kind === 'conflict') {
    return (
      <InlineNotice
        severity="error"
        announce
        title={T.conflict}
        actions={
          onReload === undefined ? undefined : (
            <Button variant="text-inherit" onClick={onReload}>
              {T.reload}
            </Button>
          )
        }
      />
    );
  }
  if (state.kind !== 'failed') return null;
  const text = serviceProblemText(state.error);
  const extra = detail?.(state.error) ?? null;
  return (
    <InlineNotice severity="error" announce title={text.message}>
      {text.hint}
      {extra}
    </InlineNotice>
  );
}
