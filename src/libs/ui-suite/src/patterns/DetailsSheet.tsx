import type { ReactNode } from 'react';
import { ModalDialog } from '../ModalDialog.tsx';
import { useWindowSizeClass } from '../use-window-size-class.ts';

/**
 * Un par etiqueta/valor de la hoja. El valor puede ser un texto o lo mismo que pinta la fila (una etiqueta de estado, una
 * celda propia del catálogo), para que la hoja muestre los datos con el formato de la lista.
 */
export interface DetailsItem {
  readonly label: string;
  readonly value: ReactNode;
}

interface DetailsSheetProps {
  /** «Categoría TRANSPORT»: nombra la hoja. */
  readonly title: string;
  readonly subtitle?: string;
  readonly items: readonly DetailsItem[];
  /** Contenido opcional bajo los datos (p. ej. una etiqueta de estado o un aviso). */
  readonly children?: ReactNode;
  readonly onClose: () => void;
}

/**
 * Hoja de detalles de solo lectura al modo del panel «Detalles» de Google Drive (D-994): hoja lateral desde `medium` y
 * pantalla completa en `compact`, con pares etiqueta/valor apilados (etiqueta en `body-small` secundaria y valor en
 * `body-large`). Es el «ver» de los mantenimientos para quien no puede editar: el código de la fila la abre, como abre
 * la hoja de edición para quien sí puede. Sin acciones de escritura; se cierra con «Cerrar» o `Escape`.
 */
export function DetailsSheet({ title, subtitle, items, children, onClose }: DetailsSheetProps) {
  const compact = useWindowSizeClass() === 'compact';
  return (
    <ModalDialog open title={title} {...(subtitle === undefined ? {} : { subtitle })} variant={compact ? 'full-screen' : 'side-sheet'} onClose={onClose}>
      <dl className="flex flex-col gap-4 pt-2">
        {items.map((item) => (
          <div key={item.label} className="flex min-w-0 flex-col gap-1">
            <dt className="text-body-small text-on-surface-variant">{item.label}</dt>
            <dd className="text-body-large break-words text-on-surface">{item.value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </ModalDialog>
  );
}
