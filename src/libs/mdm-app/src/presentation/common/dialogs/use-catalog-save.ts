import { useRef } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { logProblem } from '../problem-text.ts';
import { useSubmitAction, type SubmitAction } from './use-submit-action.ts';

/** Lo que cada formulario de catálogo aporta al guardado común. */
export interface CatalogSave<Errors extends object> {
  /** Los errores locales del borrador: `{}` si no hay. */
  readonly validate: () => Errors;
  readonly setErrors: (errors: Errors) => void;
  /** Antes de escribir (p. ej. revisar el impacto de un cambio): `true` detiene este envío sin error. */
  readonly beforeWrite?: () => Promise<boolean>;
  /** El alta o la edición con la versión cargada. */
  readonly write: () => Promise<unknown>;
  readonly afterWrite: () => Promise<void>;
  /** El aviso de éxito («Tipo X creado.», «Cambios guardados.»), al guardar. */
  readonly successText: () => string;
  readonly showSnackbar: (text: string) => void;
  readonly onClose: () => void;
  /** Error del servidor → campo (UX-MDM-001 §6.1, «Dónde»); `null` si va en el aviso del formulario. */
  readonly rejection: (error: unknown) => Errors | null;
  /** La operación del contrato, para el registro de errores (`C-20`, `C-21`…), al registrarlo. */
  readonly operation: () => string;
}

/**
 * Guardado común de los formularios de catálogo de MDM: valida (los errores van a sus campos y el resumen recibe el foco), escribe
 * una sola vez, y tras guardar refresca la caché, avisa y cierra. `412` queda para «Recargar y revisar»; un rechazo con campo se
 * pinta en él; el resto, al aviso del formulario, registrado con su operación. Cada formulario conserva sus campos y su validación.
 */
export function useCatalogSave<Errors extends object>(save: CatalogSave<Errors>): SubmitAction {
  const saved = useRef(false);
  return useSubmitAction(async () => {
    if (saved.current) return { kind: 'idle' };
    const found = save.validate();
    save.setErrors(found);
    if (Object.keys(found).length > 0) return { kind: 'invalid' };
    if (save.beforeWrite !== undefined && (await save.beforeWrite())) return { kind: 'idle' };
    const outcome = await attemptWrite(save.write);
    if (outcome.kind === 'saved') {
      saved.current = true;
      await save.afterWrite();
      save.showSnackbar(save.successText());
      save.onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    const mapped = save.rejection(outcome.error);
    if (mapped !== null) {
      save.setErrors(mapped);
      return { kind: 'invalid' };
    }
    logProblem(save.operation(), outcome.error);
    return { kind: 'failed', error: outcome.error };
  });
}
