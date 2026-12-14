import { useId, useLayoutEffect, useRef, useState } from 'react';
import { announceFieldEdited } from './patterns/ErrorSummary.tsx';
import { editTypedTime, isValidTime } from './dates.ts';
import { FieldError } from './FieldError.tsx';
import { joinClasses } from './join-classes.ts';

interface TimeFieldProps {
  readonly label: string;
  readonly name?: string;
  /** `hh:mm` de 24 h, o el texto escrito si aún no es una hora válida. */
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly error?: string | undefined;
  readonly help?: string | undefined;
  readonly fieldId?: string;
  readonly changed?: boolean;
  readonly className?: string;
  /** Con `''`, el campo recibe el foco al abrirse el `ModalDialog` que lo contiene (como en `TextField`). */
  readonly 'data-autofocus'?: string | undefined;
}

/** Lo que se dice al momento si las cuatro cifras no forman una hora (`25:99`). */
const IMPOSSIBLE_TIME = 'Escribe una hora válida, de 00:00 a 23:59.';

/** El error que se ve: el de quien monta el campo o, sin él, el de una hora imposible ya completa. */
function errorShown(error: string | undefined, current: string): string | undefined {
  if (error !== undefined && error !== '') return error;
  return current.length === 5 && !isValidTime(current) ? IMPOSSIBLE_TIME : undefined;
}

/**
 * Campo de hora: se escribe en `hh:mm` de 24 h y los dos puntos se ponen solos. PROTOTIPO (pedido del SM,
 * 2026-11-11): sin la esfera de reloj del selector de M3, que al cliente no le gustó. Con la hora completa se puede
 * seguir corrigiendo: lo escrito reemplaza la cifra que sigue al cursor (`editTypedTime`), y una hora imposible se
 * marca al momento. El mínimo (la hora actual cuando la fecha es hoy) lo avisa quien monta el campo.
 */
export function TimeField({ label, name, value, defaultValue = '', onValueChange, error, help, fieldId, changed = false, className, 'data-autofocus': autofocus }: TimeFieldProps) {
  const autoId = useId();
  const id = fieldId ?? autoId;
  const supportingTextId = `${id}-apoyo`;
  const [internal, setInternal] = useState(defaultValue);
  const current = value ?? internal;
  const shownError = errorShown(error, current);
  const hasError = shownError !== undefined;
  const inputRef = useRef<HTMLInputElement>(null);
  // El cursor tras reformatear lo escrito: React pone el valor nuevo y aquí se devuelve el cursor a su sitio.
  const caretRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const input = inputRef.current;
    const caret = caretRef.current;
    if (input === null || caret === null || document.activeElement !== input) return;
    caretRef.current = null;
    input.setSelectionRange(caret, caret);
  });

  function change(nextValue: string): void {
    announceFieldEdited(document.getElementById(id));
    setInternal(nextValue);
    onValueChange?.(nextValue);
  }

  return (
    <div className={joinClasses('relative flex min-w-0 flex-col gap-1', className)}>
      <div className="relative">
        {name !== undefined && <input type="hidden" name={name} value={current} />}
        <input
          id={id}
          type="text"
          ref={inputRef}
          inputMode="numeric"
          autoComplete="off"
          placeholder="hh:mm"
          aria-invalid={hasError ? true : undefined}
          aria-describedby={hasError || help !== undefined ? supportingTextId : undefined}
          data-changed={changed ? '' : undefined}
          data-autofocus={autofocus}
          value={current}
          onChange={(event) => {
            const input = event.currentTarget;
            const inputType = (event.nativeEvent as InputEvent).inputType;
            const edited = editTypedTime(input.value, input.selectionStart ?? input.value.length, inputType, current);
            caretRef.current = edited.caret;
            change(edited.value);
          }}
          className={
            'peer h-14 w-full rounded-xs border border-outline bg-transparent px-4 text-body-large text-on-surface tabular-nums placeholder:text-on-surface-variant ' +
            'focus:border-2 focus:border-primary focus:outline-none data-changed:border-2 data-changed:border-primary aria-invalid:border-error aria-invalid:focus:border-error'
          }
        />
        <label
          htmlFor={id}
          className="pointer-events-none absolute inset-x-3 -top-2 z-10 flex text-body-small text-on-surface-variant peer-focus:text-primary peer-aria-invalid:text-error"
        >
          <span className="pointer-events-auto min-w-0 truncate bg-(--field-background) px-1">{label}</span>
        </label>
      </div>
      {hasError && <FieldError id={supportingTextId} message={shownError} />}
      <p id={hasError ? undefined : supportingTextId} className="px-4 text-body-small text-on-surface-variant">
        {help ?? 'Hora de Lima, de 00:00 a 23:59.'}
      </p>
    </div>
  );
}
