import { Icon } from '@suite/ui';
import { useId, useState } from 'react';
import { COMMON_TEXTS } from './common-texts.ts';

/** Ayuda de una sección: qué es en una frase y, a demanda, cómo se usa. */
export interface SectionHelpText {
  readonly intro: string;
  readonly details: readonly string[];
}

/**
 * Ayuda en contexto (WCAG 3.3.5): la frase de introducción siempre visible bajo la pestaña y el detalle detrás de
 * «Más información», un botón con `aria-expanded` que no tapa nada. Texto visible y no un _tooltip_ (WCAG 1.4.13).
 */
export function SectionHelp({ help }: { readonly help: SectionHelpText }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  return (
    <div className="flex flex-col gap-1 rounded-md bg-surface-container-low px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <Icon name="info" className="mt-1 size-5 text-on-surface-variant" />
        <p className="min-w-0 flex-1 text-body-medium text-on-surface-variant">{help.intro}</p>
        {help.details.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen((value) => !value)}
            className="state-layer target-48 inline-flex items-center gap-1 rounded-full px-2 text-label-large text-primary"
          >
            {open ? COMMON_TEXTS.lessInfo : COMMON_TEXTS.moreInfo}
            <Icon name={open ? 'expand_less' : 'expand_more'} className="size-4.5" />
          </button>
        )}
      </div>
      <ul id={detailsId} hidden={!open} className="ms-8 list-disc ps-4 text-body-medium text-on-surface-variant">
        {help.details.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
