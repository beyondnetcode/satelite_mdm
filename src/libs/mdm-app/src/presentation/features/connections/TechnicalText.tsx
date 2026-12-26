import { Button, downloadFile, useSnackbar } from '@suite/ui';
import { COMPOSER_TEXTS as T } from './composer-texts.ts';

interface TechnicalTextProps {
  /** Qué es: nombra la región que se desplaza. */
  readonly label: string;
  readonly text: string;
  /** Con nombre, también se puede descargar. */
  readonly fileName?: string;
}

/** Un texto para copiar (mensaje, esquema o SQL). Conserva sus líneas: si no cabe, se desplaza dentro de su caja. */
export function TechnicalText({ label, text, fileName }: TechnicalTextProps) {
  const snackbar = useSnackbar();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      snackbar.show({ text: T.copied });
    } catch {
      snackbar.show({ text: T.copyFailed });
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- región que se desplaza: sin foco, el teclado no podría recorrerla (WCAG 2.1.1) */}
      <div role="region" aria-label={label} tabIndex={0} className="scrollbar-slim max-h-96 overflow-auto rounded-md bg-surface-container-highest p-3">
        <pre translate="no" className="text-body-small">
          {text}
        </pre>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {fileName !== undefined && (
          <Button size="xs" icon="download" onClick={() => downloadFile(text, fileName, 'application/sql')}>
            {T.download}
          </Button>
        )}
        <Button size="xs" icon="content_copy" onClick={() => void copy()}>
          {T.copy}
        </Button>
      </div>
    </div>
  );
}
