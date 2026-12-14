import type { ReactNode } from 'react';
import { joinClasses } from '../join-classes.ts';

interface DockedActionBarProps {
  /** Nota a la izquierda, en `body-medium` (p. ej. «Guardar no envía nada al TMS.»). */
  readonly note?: ReactNode;
  /**
   * Nombre de la región (p. ej. «Acciones del formulario»): el lector de pantalla salta a las acciones y las pruebas las buscan
   * en ella y no entre todos los botones del formulario (G-1339). Sin él es un `div` sin rol.
   */
  readonly label?: string;
  /** Las acciones, a la derecha: la principal al final. */
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Composición de M3 (D-021): barra de acciones acoplada al pie de un formulario largo (UX-SIL-001 §3.4), en
 * `surface-container`, siempre visible al desplazar. Se usa en escritorio; en `compact` las acciones van en la barra superior
 * del diálogo de pantalla completa. **Mide lo mismo que la columna del formulario y empieza donde empieza ella**
 * (UI-SUITE-001 §4.4, PS-08): antes sangraba 24 dp a cada lado y sus bordes no coincidían con los de los campos.
 */
export function DockedActionBar({ note, label, children, className }: DockedActionBarProps) {
  return (
    <div
      role={label === undefined ? undefined : 'region'}
      aria-label={label}
      data-pattern="docked-action-bar"
      className={joinClasses('sticky bottom-0 z-20 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 bg-surface-container px-4 py-3', className)}
    >
      {note === undefined || note === null ? null : <div className="mr-auto text-body-medium text-on-surface-variant">{note}</div>}
      {children}
    </div>
  );
}
