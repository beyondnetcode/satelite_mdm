import { Button, InlineNotice, ModalDialog, useWindowSizeClass } from '@suite/ui';
import { useEffect, useRef, useState, type SubmitEvent, type ReactNode } from 'react';
import { COMMON_TEXTS } from '../common-texts.ts';

interface Props {
  readonly title: string;
  readonly formId: string;
  /** Verbo de la acción: «Guardar», «Agregar». */
  readonly submitLabel: string;
  /** Texto del botón mientras se envía; por omisión «Guardando…». */
  readonly pendingLabel?: string;
  /** Envío del formulario: el `submit` de `useSubmitAction` (Action de React 19). */
  readonly onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  readonly pending: boolean;
  /** Sin lo necesario para enviar (catálogos cargando): la acción queda deshabilitada. */
  readonly disabled?: boolean;
  /** Hay cambios sin guardar: cerrar pide confirmación. */
  readonly dirty: boolean;
  readonly onClose: () => void;
  /** Avisos al inicio del formulario: resumen de errores, D-MDM-14, error sin campo. */
  readonly notices?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Formulario en diálogo (UX-MDM-001 §5.6; UI-MDM-001 §3.5): a pantalla completa en `compact` y hoja lateral modal
 * desde `medium`, con `ModalDialog` de `ui-suite` (`<dialog>` nativo: foco atrapado, `Escape`, resto inerte). El
 * foco inicial va al campo marcado con `data-autofocus`. Con cambios sin guardar, `Escape`, «Cerrar» y «Cancelar»
 * piden confirmación en lugar de cerrar (AC-09). Mientras se envía, el botón queda en progreso sin perder el foco.
 */
export function FormSheet({ title, formId, submitLabel, pendingLabel = COMMON_TEXTS.saving, onSubmit, pending, disabled = false, dirty, onClose, notices, children }: Props) {
  const compact = useWindowSizeClass() === 'compact';
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const keepEditing = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirmingDiscard) keepEditing.current?.focus();
  }, [confirmingDiscard]);

  function requestClose(): void {
    if (pending) return;
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  }

  return (
    <ModalDialog
      open
      title={title}
      variant={compact ? 'full-screen' : 'side-sheet'}
      // Con cambios, la plataforma no cierra con `Escape`: lo intercepta el formulario para confirmar.
      closable={!dirty && !pending}
      onClose={requestClose}
      actions={
        <>
          <Button onClick={requestClose}>{COMMON_TEXTS.cancel}</Button>
          <Button type="submit" form={formId} variant="filled" aria-disabled={pending || disabled ? true : undefined} aria-busy={pending}>
            {pending ? pendingLabel : submitLabel}
          </Button>
        </>
      }
    >
      {/* Con cambios, `Escape` no lo resuelve la plataforma (`closable`): aquí se pide confirmación. El de un diálogo anidado
          (el calendario modal en `compact`) es suyo y no se toca: anularlo lo dejaría sin poder cerrarse (G-774). */}
      <div
        role="presentation"
        onKeyDown={(event) => {
          const nested = event.target instanceof Element && event.target.closest('dialog') !== event.currentTarget.closest('dialog');
          if (event.key === 'Escape' && !nested && (dirty || pending)) {
            event.preventDefault();
            requestClose();
          }
        }}
      >
        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            // Sin catálogos no se envía; el envío en curso lo descarta `useSubmitAction`.
            if (disabled) event.preventDefault();
            else onSubmit(event);
          }}
          className="flex flex-col gap-4 pt-2"
        >
          {confirmingDiscard && (
            <InlineNotice
              severity="warning"
              announce
              title={COMMON_TEXTS.discardTitle}
              actions={
                <>
                  <Button ref={keepEditing} variant="text-inherit" onClick={() => setConfirmingDiscard(false)}>
                    {COMMON_TEXTS.keepEditing}
                  </Button>
                  <Button variant="text-inherit" onClick={onClose}>
                    {COMMON_TEXTS.discard}
                  </Button>
                </>
              }
            >
              {COMMON_TEXTS.discardBody}
            </InlineNotice>
          )}
          {notices}
          {children}
        </form>
      </div>
    </ModalDialog>
  );
}
