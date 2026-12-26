import { joinClasses } from '@suite/ui';
import type { ReactNode } from 'react';
import { COMMON_TEXTS } from './common-texts.ts';

interface Props {
  readonly fieldId: string;
  readonly label: string;
  /** `.csv,.zip`, `.xlsx`…: lo que ofrece el selector; el servidor vuelve a comprobarlo. */
  readonly accept: string;
  readonly help: string;
  readonly error?: string | undefined;
  readonly disabled?: boolean;
  /** Foco inicial del diálogo (`data-autofocus`, que resuelve `ModalDialog`). */
  readonly initialFocus?: boolean;
  readonly onFile: (file: File | null) => void;
  /** Debajo del texto de apoyo (p. ej. el enlace al lote repetido). */
  readonly children?: ReactNode;
}

/**
 * Selector de archivo de los formularios de importación (puertos de UN/LOCODE, clases IMO): etiqueta visible con su
 * marca de obligatorio, el texto de apoyo o el error enlazado por `aria-describedby` y el botón nativo con los tokens
 * del sistema. Un control nativo: teclado, lector de pantalla y arrastre los resuelve la plataforma.
 */
export function FileField({ fieldId, label, accept, help, error, disabled = false, initialFocus = false, onFile, children }: Props) {
  const hasError = error !== undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={fieldId} className="text-title-small text-on-surface">
        {label}
        <span aria-hidden="true"> *</span> <span className="sr-only">{COMMON_TEXTS.requiredMark}</span>
      </label>
      <input
        id={fieldId}
        {...(initialFocus ? { 'data-autofocus': '' } : {})}
        type="file"
        accept={accept}
        required
        aria-invalid={hasError ? true : undefined}
        aria-describedby={`${fieldId}-apoyo`}
        disabled={disabled}
        className={joinClasses(
          'min-h-12 rounded-sm text-body-medium file:me-3 file:min-h-10 file:rounded-full file:border file:border-outline file:bg-surface file:px-4 file:text-label-large file:text-primary',
          hasError && 'text-error',
        )}
        onChange={(event) => onFile(event.target.files?.[0] ?? null)}
      />
      <p id={`${fieldId}-apoyo`} className={joinClasses('text-body-small', hasError ? 'text-error' : 'text-on-surface-variant')}>
        {error ?? help}
      </p>
      {children}
    </div>
  );
}
