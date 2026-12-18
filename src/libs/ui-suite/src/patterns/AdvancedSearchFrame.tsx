import type { ReactNode } from 'react';
import { Button } from '../Button.tsx';
import { ModalDialog } from '../ModalDialog.tsx';
import { localized } from '../i18n.tsx';

/** Textos fijos del marco; los de «Buscar» y «Restablecer» los da cada pantalla. */
export const ADVANCED_SEARCH_TEXTS = localized({
  es: { cancel: 'Cancelar' },
  en: { cancel: 'Cancel' },
});

interface Props {
  readonly open: boolean;
  /** Cierra sin aplicar: la X, «Cancelar», `Escape` y el clic en el fondo. La pantalla descarta el borrador. */
  readonly onClose: () => void;
  /** `basic` desde `medium`; en `compact`, la hoja inferior o la pantalla completa que use la pantalla. */
  readonly variant: 'basic' | 'bottom-sheet' | 'full-screen';
  readonly title: string;
  /**
   * `id` del `<form>` del borrador, que la pantalla pone en `children`: la acción principal lo envía. Su `onSubmit` valida y
   * aplica, y la pantalla decide si cierra.
   */
  readonly formId: string;
  readonly submitLabel: string;
  /** «Restablecer»: vacía el borrador sin tocar la lista ni cerrar. Sin él, no se muestra. */
  readonly onReset?: () => void;
  readonly resetLabel?: string;
  /** El `<form>` del borrador, con `id={formId}`. */
  readonly children: ReactNode;
}

/**
 * Marco común de la búsqueda avanzada que abre el botón `tune` de una lista (UI-MDM-001 §5.2, UI-SIL-001 §4.6): diálogo
 * modal de M3 con su título, un botón «Cerrar» (X), y las acciones «Restablecer» (al inicio), «Cancelar» y la principal,
 * que aplica. La X, «Cancelar» y `Escape` cierran SIN aplicar: no envían el formulario, así que no disparan ninguna
 * consulta (ADR-0283). El `<dialog>` atrapa el foco y, al cerrar, lo devuelve al botón que lo abrió (ADR-0110 P-UX-08).
 */
export function AdvancedSearchFrame({ open, onClose, variant, title, formId, submitLabel, onReset, resetLabel, children }: Props) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      variant={variant}
      title={title}
      closeButton
      actions={
        <>
          {onReset !== undefined && resetLabel !== undefined && (
            <Button onClick={onReset} className="me-auto">
              {resetLabel}
            </Button>
          )}
          <Button onClick={onClose}>{ADVANCED_SEARCH_TEXTS.cancel}</Button>
          <Button type="submit" form={formId} variant="filled">
            {submitLabel}
          </Button>
        </>
      }
    >
      {children}
    </ModalDialog>
  );
}
