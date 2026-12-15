import { isHexColor } from '@sil/ui-tokens';
import { Button, TextField } from '@suite/ui';
import { useId, type ChangeEvent } from 'react';
import { BRANDING_TEXTS as T } from './texts.ts';

/** Lee un archivo como `data:`; avisa si no se pudo o si supera el tope (en caracteres del `data:`). */
export function readAsDataUrl(file: File, max: number, done: (result: { readonly value: string } | { readonly error: 'large' | 'unreadable' }) => void) {
  const reader = new FileReader();
  reader.addEventListener('load', () => {
    const value = typeof reader.result === 'string' ? reader.result : '';
    if (value === '') done({ error: 'unreadable' });
    else if (value.length > max) done({ error: 'large' });
    else done({ value });
  });
  reader.addEventListener('error', () => done({ error: 'unreadable' }));
  reader.readAsDataURL(file);
}

/** Botón de subir archivo: un `<label>` con aspecto de botón delineado sobre un `<input type="file">` accesible. */
export function FilePicker({
  label,
  accept,
  describedBy,
  onFile,
}: {
  readonly label: string;
  readonly accept: string;
  readonly describedBy: string;
  readonly onFile: (file: File) => void;
}) {
  const inputId = useId();
  const read = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) onFile(file);
  };
  return (
    // El campo de archivo está oculto a la vista: el anillo de foco lo pinta el contenedor cuando el campo lo recibe.
    <span className="focus-ring-has inline-flex rounded-button">
      <label
        htmlFor={inputId}
        className="state-layer target-48 inline-flex min-h-10 cursor-pointer items-center rounded-button border border-outline px-4 text-label-large text-primary"
      >
        {label}
      </label>
      <input id={inputId} type="file" accept={accept} className="sr-only" aria-describedby={describedBy} onChange={read} />
    </span>
  );
}

/** Un recurso gráfico: miniatura, subir o reemplazar, quitar, y su ayuda o error. */
export function AssetField({
  label,
  help,
  value,
  accept,
  error,
  onPick,
  onRemove,
}: {
  readonly label: string;
  readonly help: string;
  readonly value: string | null;
  readonly accept: string;
  readonly error: string | undefined;
  readonly onPick: (file: File) => void;
  readonly onRemove: () => void;
}) {
  const helpId = useId();
  return (
    <div role="group" aria-label={label} className="flex gap-4 rounded-medium border border-outline-variant p-4">
      <div className="flex size-20 shrink-0 items-center justify-center rounded-small bg-surface-container">
        {value === null ? (
          <span className="px-2 text-center text-label-small text-on-surface-variant">{T.assets.none}</span>
        ) : (
          <img src={value} alt={label} className="max-h-full max-w-full object-contain" />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="text-title-small">{label}</span>
        <div className="flex flex-wrap items-center gap-2">
          <FilePicker label={value === null ? T.assets.choose(label) : T.assets.replace(label)} accept={accept} describedBy={helpId} onFile={onPick} />
          {value !== null && (
            <Button variant="text" onClick={onRemove}>
              {T.assets.remove(label)}
            </Button>
          )}
        </div>
        <p id={helpId} className={error === undefined ? 'text-body-small text-on-surface-variant' : 'text-body-small text-error'}>
          {error ?? help}
        </p>
      </div>
    </div>
  );
}

/**
 * Un color semilla: «Automático» (lo deriva la plataforma) o uno propio con selector y `#rrggbb`. El interruptor dice si
 * hay color propio; el selector nativo da la rueda de color y el campo de texto permite pegar el código corporativo.
 */
export function SeedField({
  label,
  help,
  value,
  fallback,
  error,
  onChange,
}: {
  readonly label: string;
  readonly help: string;
  readonly value: string | null;
  /** El color que se ve ahora (el derivado), para partir de él al elegir uno propio. */
  readonly fallback: string;
  readonly error: string | undefined;
  readonly onChange: (value: string | null) => void;
}) {
  const own = value !== null;
  const swatch = own && isHexColor(value) ? value : fallback;
  return (
    <div className="flex flex-col gap-2 rounded-medium border border-outline-variant p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={own}
          onChange={(event) => onChange(event.target.checked ? fallback : null)}
          aria-label={T.palette.useCustom(label)}
          className="mt-1 size-5 shrink-0 cursor-pointer accent-primary"
        />
        <span className="flex flex-col">
          <span className="text-title-small">{label}</span>
          <span className="text-body-small text-on-surface-variant">{help}</span>
        </span>
      </label>
      <div className="flex items-start gap-3">
        <input
          type="color"
          value={swatch}
          disabled={!own}
          aria-label={T.palette.picker(label)}
          onChange={(event) => onChange(event.target.value)}
          className="mt-1 size-12 shrink-0 cursor-pointer rounded-small border border-outline bg-transparent disabled:cursor-not-allowed disabled:opacity-38"
        />
        {own ? (
          <TextField label={T.palette.hex(label)} value={value} onChange={(event) => onChange(event.target.value.trim())} error={error} className="flex-1" />
        ) : (
          <p className="mt-3 text-body-medium text-on-surface-variant">
            {T.palette.automatic} · {fallback}
          </p>
        )}
      </div>
    </div>
  );
}
