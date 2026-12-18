import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../Icon.tsx';
import { InlineNotice } from '../InlineNotice.tsx';
import { UI_TEXTS } from '../ui-texts.ts';

/**
 * Evento que el enlace del resumen lanza sobre el control antes de darle el foco: un formulario con secciones ocultas
 * (pestañas) lo escucha para mostrar la sección del control, que mientras está oculta no admite el foco. Si el control abre
 * algo (el botón de un modal) y el error es de un campo de dentro, el evento lo nombra en su `detail` (`RevealFieldDetail`):
 * lo que se abre deja el foco en ese campo y no en el primero con error. Sin él, `detail` es `null`, como siempre.
 */
export const REVEAL_FIELD_EVENT = 'sil:reveal-field';

/** El `detail` de `REVEAL_FIELD_EVENT` cuando el error es de un campo dentro de lo que abre el control (`SummaryError.innerField`). */
export interface RevealFieldDetail {
  readonly innerField: string;
}

/**
 * Evento que un campo lanza al cambiar su valor por una vía que no es el teclado (elegir en una lista o en el calendario):
 * el navegador no emite `input` en esos casos. El formulario lo usa, con los `input` y `change` nativos, para quitar el error
 * de un campo en cuanto se corrige.
 */
export const FIELD_EDITED_EVENT = 'sil:field-edited';

/** Avisa al formulario que el campo `element` cambió de valor. */
export function announceFieldEdited(element: HTMLElement | null): void {
  element?.dispatchEvent(new CustomEvent(FIELD_EDITED_EVENT, { bubbles: true }));
}

/**
 * Lo provee un `ErrorDialog` a lo que lleva dentro: la forma de cerrarlo. Un enlace del resumen que está en un diálogo lo
 * cierra antes de llevar al campo (con el diálogo abierto el resto de la página no admite el foco).
 */
export const ErrorNavigationContext = createContext<(() => void) | null>(null);

/**
 * Lleva el foco a un control: abre su sección si está oculta y, si hay un diálogo de errores abierto, lo cierra antes. Con
 * `innerField`, el control abre algo (un modal) y el foco debe acabar en ese campo de dentro: viaja en el aviso.
 */
export function useGoToField(): (fieldId: string, innerField?: string) => void {
  const closeDialog = useContext(ErrorNavigationContext);
  return (fieldId, innerField) => {
    const go = (): void => {
      const field = document.getElementById(fieldId);
      const detail: RevealFieldDetail | null = innerField === undefined ? null : { innerField };
      field?.dispatchEvent(new CustomEvent(REVEAL_FIELD_EVENT, { bubbles: true, detail }));
      field?.focus();
    };
    if (closeDialog === null) go();
    else {
      closeDialog();
      window.setTimeout(go, 0);
    }
  };
}

export interface SummaryError {
  /** Id del control que recibe el foco al pulsar el enlace. */
  readonly fieldId: string;
  /** Nombre del campo tal como lo ve el usuario; sin él, el enlace es solo el mensaje (que ya nombra el campo). */
  readonly label?: string | undefined;
  readonly message: string;
  /** La sección del formulario a la que pertenece el campo: en el diálogo, los errores se agrupan por ella. */
  readonly group?: string;
  /**
   * Si `fieldId` es un control que abre algo (el botón de un modal) y el error es de un campo de dentro: el nombre de ese
   * campo. El enlace lo pasa en el aviso (`RevealFieldDetail`) para que lo que se abre le dé el foco a él (WCAG 2.4.3).
   */
  readonly innerField?: string;
}

/**
 * Clave de un error en la lista: varios pueden llevar al mismo control (p. ej. los datos de una línea que viven en un modal
 * llevan al botón que lo abre), así que el id del control no basta.
 */
const keyOf = (error: SummaryError): string => `${error.fieldId}|${error.label ?? ''}|${error.message}`;

/** «Etiqueta: mensaje», o solo el mensaje si el error no trae etiqueta. */
function ErrorText({ error }: { readonly error: SummaryError }) {
  if (error.label === undefined) return <>{error.message}</>;
  return (
    <>
      <span className="text-label-large">{error.label}</span>: {error.message}
    </>
  );
}

/** Título por omisión del resumen. */
/** El título en español, por compatibilidad de la API pública; el componente usa el del idioma actual. */
export const ERROR_SUMMARY_TITLE = 'Revisa los campos marcados.';

interface ErrorSummaryProps {
  readonly title?: string;
  readonly errors: readonly SummaryError[];
  /**
   * Intento de envío con errores. Con él, el resumen recibe el foco cada vez que cambia —aunque los errores sean los
   * mismos— en lugar de anunciarse (WCAG 2.4.3 y 3.3.1: no se lee dos veces). Sin él, se anuncia como alerta y quien
   * lo monta decide el foco.
   */
  readonly attempt?: number;
  /**
   * Sin `attempt`, si se anuncia como alerta (por omisión, sí). Con `false`, quien lo monta lleva el foco a un
   * contenedor propio que comparte con otros avisos (p. ej. el inicio de sesión): así se lee una sola vez.
   */
  readonly announce?: boolean;
  /** Contenido después de la lista (p. ej. un enlace al recurso que causó el error). */
  readonly children?: ReactNode;
}

/**
 * Composición de M3 (D-021): resumen de errores de un formulario (WCAG 3.3.1). Un aviso en línea de error con
 * un enlace por campo, «Etiqueta: mensaje» o solo el mensaje, que lleva el foco al control. Fuera de un diálogo, sin
 * errores ni contenido no se pinta; dentro de un `ErrorDialog` no hay caja y los errores van agrupados por sección. Lo
 * usan el registro y la modificación de SIL, los formularios de MDM, el inicio de sesión de la suite y cualquier
 * formulario que valide al enviar.
 */
export function ErrorSummary({ title = UI_TEXTS.errorSummaryTitle, errors, attempt, announce = true, children }: ErrorSummaryProps) {
  const goTo = useGoToField();
  const inDialog = useContext(ErrorNavigationContext) !== null;
  const container = useRef<HTMLDivElement>(null);

  // Mover el foco es sincronizar con el DOM, un sistema externo: va en un efecto, no en el render.
  useEffect(() => {
    if (attempt !== undefined && attempt > 0) container.current?.focus();
  }, [attempt]);

  // Dentro de un diálogo no hay caja roja (el diálogo ya es el aviso): los errores van agrupados por sección, cada uno como
  // una fila entera que lleva al campo.
  if (inDialog) {
    const groups = [...new Set(errors.map((error) => error.group ?? ''))];
    return (
      <div role="alert" className="text-body-medium">
        <p className="px-6 pt-4 text-on-surface-variant">{title}</p>
        {groups.map((group) => (
          <section key={group} aria-label={group === '' ? undefined : group} className="pt-2">
            {group !== '' && <h3 className="px-6 pt-2 pb-1 text-label-large text-primary">{group}</h3>}
            <ul>
              {errors
                .filter((error) => (error.group ?? '') === group)
                .map((error) => (
                  <li key={keyOf(error)}>
                    <a
                      href={`#${error.fieldId}`}
                      className="state-layer flex min-h-12 items-center gap-3 px-6 py-2 text-on-surface no-underline"
                      onClick={(event) => {
                        event.preventDefault();
                        goTo(error.fieldId, error.innerField);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <ErrorText error={error} />
                      </span>
                      <Icon name="navigate_next" className="size-5 shrink-0 text-on-surface-variant" />
                    </a>
                  </li>
                ))}
            </ul>
          </section>
        ))}
        {children !== undefined && <div className="px-6 pt-2">{children}</div>}
      </div>
    );
  }
  if (errors.length === 0 && children === undefined) return null;
  const notice = (
    <InlineNotice severity="error" announce={attempt === undefined && announce} title={title}>
      <ul className="mt-1 list-disc pl-5">
        {errors.map((error) => (
          <li key={keyOf(error)} className="py-1">
            <a
              href={`#${error.fieldId}`}
              className="underline"
              onClick={(event) => {
                event.preventDefault();
                goTo(error.fieldId, error.innerField);
              }}
            >
              {error.label === undefined ? error.message : `${error.label}: ${error.message}`}
            </a>
          </li>
        ))}
      </ul>
      {children}
    </InlineNotice>
  );
  if (attempt === undefined) return notice;
  return (
    <div ref={container} tabIndex={-1} className="rounded-md">
      {notice}
    </div>
  );
}
