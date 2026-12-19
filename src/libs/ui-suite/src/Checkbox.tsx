import { useId, type ReactNode } from 'react';
import { CheckboxControl } from './selection-control.tsx';

interface Props {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  /** Qué produce la casilla; se asocia como descripción accesible. */
  readonly description?: ReactNode;
  /** Mientras se envía: no cambia, pero conserva el foco y el contraste (UI-MDM-001 §4.2). */
  readonly readOnly?: boolean;
  readonly fieldId?: string;
  readonly error?: string | undefined;
  /**
   * La etiqueta no se ve (sigue siendo el nombre accesible): para la casilla de selección de una fila de tabla, cuyo
   * contexto ya da la fila. Conserva el objetivo de 48 × 48 dp.
   */
  readonly hideLabel?: boolean;
}

/**
 * Casilla de M3 con su etiqueta y un objetivo de 48 dp (WCAG 2.5.8): contenedor de 18 dp con forma `xs` y capa de estado
 * de 40 dp sobre un `input` nativo (G-365, `CheckboxControl`). Promovida de MDM a `ui-suite` (UI-MDM-001 §5.3).
 */
export function Checkbox({ label, checked, onChange, description, readOnly = false, fieldId, error, hideLabel = false }: Props) {
  const autoId = useId();
  const id = fieldId ?? autoId;
  const descriptionId = `${id}-apoyo`;
  const hasError = error !== undefined && error !== '';
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={hideLabel ? 'flex size-12 cursor-pointer items-center justify-center' : 'flex min-h-12 cursor-pointer items-center gap-1'}>
        <CheckboxControl
          id={id}
          checked={checked}
          invalid={hasError}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={description !== undefined || hasError ? descriptionId : undefined}
          onChange={(event) => {
            if (!readOnly) onChange(event.target.checked);
          }}
        />
        <span className={hideLabel ? 'sr-only' : 'text-body-large'}>{label}</span>
      </label>
      {(description !== undefined || hasError) && (
        <p id={descriptionId} className={hasError ? 'ps-11 text-body-small text-error' : 'ps-11 text-body-small text-on-surface-variant'}>
          {hasError ? error : description}
        </p>
      )}
    </div>
  );
}
