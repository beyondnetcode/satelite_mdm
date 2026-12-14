import { TABLE_STYLES } from '@suite/ui';
import type { ReactNode } from 'react';
import { useDialogHost, type DialogHost, type FocusTarget } from './dialogs/use-dialog-host.ts';

/** Selector del código de una fila (`data-{attribute}="{id}"`): el foco vuelve a él al cerrar la hoja que abrió. */
export function rowCodeTarget(attribute: string, id: string): FocusTarget {
  return () => document.querySelector<HTMLElement>(`[data-${attribute}="${id}"]`);
}

interface Props {
  /** Nombre del atributo `data-…` que marca el código (sin el prefijo): p. ej. `contact-code`. */
  readonly attribute: string;
  /** Identificador de la fila en el atributo: lo que busca `rowCodeTarget`. */
  readonly id: string;
  readonly onOpen: () => void;
  readonly children: ReactNode;
}

/**
 * Código o identificador de una fila de las listas internas de una ficha como enlace a su hoja (patrón de la suite: el
 * código abre la hoja de edición para quien puede editar ese registro y la de detalles de solo lectura para quien no).
 * Mismo marcado que el `CodeButton` de los mantenimientos: `aria-haspopup="dialog"` y `TABLE_STYLES.codeButton`.
 */
export function RowCodeButton({ attribute, id, onOpen, children }: Props) {
  const marker = { [`data-${attribute}`]: id };
  return (
    <button type="button" aria-haspopup="dialog" {...marker} onClick={onOpen} className={TABLE_STYLES.codeButton}>
      {children}
    </button>
  );
}

const NO_FALLBACK: FocusTarget = () => null;

/**
 * La hoja de detalles de solo lectura de una lista interna: una abierta a la vez y, al cerrarla, el foco vuelve al código
 * que la abrió (WCAG 2.4.3), como el resto de diálogos de la ficha.
 */
export function useRowDetails<T>(): DialogHost<T> {
  return useDialogHost<T>(NO_FALLBACK, 0);
}
