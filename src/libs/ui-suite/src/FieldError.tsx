import { Icon } from './Icon.tsx';
import { UI_TEXTS } from './ui-texts.ts';

/**
 * El error de un campo, sin ocupar alto: un icono sobre el borde superior derecho (en una muesca, como la etiqueta) y, al pasar el
 * cursor o enfocarlo, el mensaje en un globo por encima del campo (no tapa lo que hay dentro, como el «···»). El `id` que el campo
 * cita en `aria-describedby` es el del MENSAJE, que nunca sale del árbol de accesibilidad: el globo se oculta con opacidad y no
 * con `display: none`, que lo quitaría de la descripción (WCAG 1.3.1 y 3.3.1), así que el lector de pantalla oye el error y no
 * «Ver el error». El contenedor del campo debe ser `relative`.
 */
export function FieldError({ id, message }: { readonly id: string; readonly message: string }) {
  return (
    <p className="group/error absolute top-0 right-3 z-20 -translate-y-1/2">
      <button
        type="button"
        aria-label={UI_TEXTS.showError}
        className="flex cursor-help items-center bg-(--field-background) px-1 text-error"
      >
        <Icon name="error" className="size-5" />
      </button>
      <span
        id={id}
        className="pointer-events-none absolute right-0 bottom-full mb-2 w-max max-w-64 rounded-xs bg-error-container px-3 py-2 text-body-small text-on-error-container opacity-0 shadow-level-2 group-focus-within/error:opacity-100 group-hover/error:opacity-100"
      >
        {message}
      </span>
    </p>
  );
}
