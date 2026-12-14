import { SESSION_TEXTS } from './session-texts.ts';

interface Props {
  /** «Callao · DEPOT» en un sistema; «UNILOG · Sede Callao» en S-02. */
  readonly text: string;
  readonly onOpen: () => void;
}

/**
 * Chip de contexto de `compact` (UX-SIL-001-A2 §3.4): sustituye a la línea de contexto de la barra, que ahí no cabe, y abre
 * «Tu sesión». El chip se ve de 32 dp, pero su objetivo es de 48 dp (WCAG 2.5.8); su nombre accesible empieza por el texto
 * visible (WCAG 2.5.3) y el texto largo se parte en líneas: a 320 px no hay desplazamiento horizontal (WCAG 1.4.10).
 */
export function SessionChip({ text, onOpen }: Props) {
  return (
    <div className="px-4">
      <button type="button" aria-label={SESSION_TEXTS.chip(text)} onClick={onOpen} className="group flex min-h-12 max-w-full cursor-pointer items-center">
        <span className="state-layer flex min-h-8 max-w-full items-center rounded-sm border border-outline-variant px-3 text-label-large text-on-surface-variant">
          <span className="min-w-0 break-words">{text}</span>
        </span>
      </button>
    </div>
  );
}
