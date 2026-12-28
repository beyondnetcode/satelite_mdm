import { useRef } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useSubmitAction, type SubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { logProblem } from '../../common/problem-text.ts';

interface GeoWrite<T> {
  /** Código de la operación en el contrato (`SU-02`): solo para el registro. */
  readonly operation: string;
  /** Falso si falta algo: el formulario ya marcó sus campos. */
  readonly validate?: () => boolean;
  readonly write: () => Promise<T>;
  /** Refresca, avisa y cierra. */
  readonly onSaved: (result: T) => Promise<void> | void;
}

/** Envío de un formulario de Geografía: comprueba, escribe una sola vez y dice si hubo conflicto de versión u otro rechazo. */
export function useGeoWrite<T>({ operation, validate, write, onSaved }: GeoWrite<T>): SubmitAction {
  const saved = useRef(false);
  return useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    if (validate?.() === false) return { kind: 'invalid' };
    const outcome = await attemptWrite(write);
    if (outcome.kind === 'saved') {
      saved.current = true;
      await onSaved(outcome.value);
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(operation, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });
}
