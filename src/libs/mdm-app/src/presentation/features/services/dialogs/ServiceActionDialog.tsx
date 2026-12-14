import { DateField, TextAreaField, useSnackbar } from '@suite/ui';
import { useId, useRef, useState, type ReactNode } from 'react';
import type { ServiceCache } from '../../../../application/service-queries.ts';
import { ConfirmDialog } from '../../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { logProblem } from '../../../common/problem-text.ts';
import { ServiceWriteNotice } from '../ServiceWriteNotice.tsx';
import { DIALOG_TEXTS as T } from '../texts.ts';

/** Texto libre que pide la acción: motivo (obligatorio en rechazar y descontinuar) o comentario para quien aprueba. */
export interface NoteField {
  readonly label: string;
  readonly required: boolean;
}

/** Fecha que pide la acción (vencer un tratamiento). */
export interface DateInput {
  readonly label: string;
  readonly help: string;
  readonly initial: string;
  /** Primera fecha que admite la acción; el selector no ofrece las anteriores. */
  readonly min?: string;
}

export interface ActionValues {
  readonly note: string | null;
  readonly date: string | null;
}

export interface ServiceActionDialogProps {
  /** En forma de pregunta. */
  readonly title: string;
  readonly confirmLabel: string;
  /** `danger` en las terminales (descartar, descontinuar, desvincular); `primary` en el resto. */
  readonly tone: 'danger' | 'primary';
  readonly children: ReactNode;
  readonly note?: NoteField;
  readonly date?: DateInput;
  /** Operación del contrato para el registro de soporte (`S-08`). */
  readonly operation: string;
  readonly write: (values: ActionValues) => Promise<unknown>;
  readonly success: string;
  readonly cache: ServiceCache;
  readonly onClose: () => void;
  /** Detalle propio del error (los requisitos de activación). */
  readonly detail?: (error: unknown) => ReactNode;
}

const NOTE_MAX = 500;

/**
 * Confirmación de una acción del servicio (UI-MDM-003 §3 y §5): diálogo básico con el título en forma de pregunta, el
 * efecto en el cuerpo, el motivo o el comentario que pide el contrato y el foco inicial en «Cancelar». Envía la versión
 * de la ficha que se pinta; ante `412` recarga la ficha y avisa, sin reintentar. Un error no cierra el diálogo.
 */
export function ServiceActionDialog({ title, confirmLabel, tone, children, note, date, operation, write, success, cache, onClose, detail }: ServiceActionDialogProps) {
  const snackbar = useSnackbar();
  const noteId = useId();
  const [noteValue, setNoteValue] = useState('');
  const [dateValue, setDateValue] = useState(date?.initial ?? '');
  const [noteError, setNoteError] = useState<string | undefined>(undefined);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const clean = noteValue.trim();
    if (note?.required === true && clean === '') {
      setNoteError(T.reasonRequired);
      document.getElementById(noteId)?.focus();
      return { kind: 'idle' };
    }
    const outcome = await cache.write(() => write({ note: clean === '' ? null : clean, date: dateValue === '' ? null : dateValue }));
    if (outcome.kind === 'saved') {
      saved.current = true;
      snackbar.show({ text: success });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(operation, outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  return (
    <ConfirmDialog
      title={title}
      confirmLabel={confirmLabel}
      tone={tone}
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<ServiceWriteNotice state={submit.state} onReload={() => void cache.refresh()} {...(detail === undefined ? {} : { detail })} />}
    >
      {children}
      {date !== undefined && <DateField label={date.label} help={date.help} min={date.min} value={dateValue} onValueChange={setDateValue} />}
      {note !== undefined && (
        <TextAreaField
          fieldId={noteId}
          label={note.required ? `${note.label} (obligatorio)` : note.label}
          required={note.required}
          max={NOTE_MAX}
          currentValue={noteValue}
          value={noteValue}
          error={noteError}
          readOnly={submit.pending}
          onChange={(event) => {
            setNoteValue(event.target.value);
            setNoteError(undefined);
          }}
        />
      )}
    </ConfirmDialog>
  );
}
