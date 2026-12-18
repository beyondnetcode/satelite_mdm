import { AdvancedSearchFrame, Checkbox, SelectField, TextField, localized, type SelectOption } from '@suite/ui';
import { useId, useState } from 'react';

/** Textos comunes de «Opciones de búsqueda» en las listas de MDM (UI-MDM-001 §5.4). */
export const FILTER_OPTIONS_TEXTS = localized({
  es: {
    title: 'Opciones de búsqueda',
    applied: (applied: number) => (applied === 0 ? 'Opciones de búsqueda' : `Opciones de búsqueda, ${String(applied)} ${applied === 1 ? 'aplicado' : 'aplicados'}`),
    submit: 'Buscar',
    reset: 'Restablecer',
  },
  en: {
    title: 'Search options',
    applied: (applied: number) => (applied === 0 ? 'Search options' : `Search options, ${String(applied)} applied`),
    submit: 'Search',
    reset: 'Reset',
  },
});

/** Un filtro del panel: texto exacto, elección de un valor (`''` = cualquiera) o sí/no. */
export type FilterOptionField =
  | { readonly kind: 'text'; readonly id: string; readonly label: string; readonly maxLength: number; readonly help?: string }
  | { readonly kind: 'select'; readonly id: string; readonly label: string; readonly options: readonly SelectOption[]; readonly emptyText: string; readonly help?: string }
  | { readonly kind: 'check'; readonly id: string; readonly label: string; readonly description?: string };

/** Borrador del panel, por `id` de campo (`text` para el texto). */
export type FilterOptionValues = Readonly<Record<string, string | boolean>>;

/** Valor de texto del borrador: `''` si falta o no es texto. */
export function optionText(values: FilterOptionValues, id: string): string {
  const value = values[id];
  return typeof value === 'string' ? value : '';
}

/** Valor sí/no del borrador: `false` si falta o no es sí/no. */
export function optionFlag(values: FilterOptionValues, id: string): boolean {
  return values[id] === true;
}

interface TextOption {
  readonly label: string;
  readonly help?: string;
  readonly maxLength: number;
  /** Motivo por el que el texto (recortado, no vacío) no se puede buscar, o `null`. */
  readonly validate: (text: string) => string | null;
}

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly compact: boolean;
  /** El texto de la barra como primer campo; sin él, el panel solo lleva filtros. */
  readonly text?: TextOption;
  readonly fields: readonly FilterOptionField[];
  /** Lo aplicado hoy: el borrador parte de aquí. */
  readonly initial: FilterOptionValues;
  /** Lo que deja «Restablecer». */
  readonly empty: FilterOptionValues;
  /** Aplica el borrador; el texto llega recortado. La pantalla cierra el panel. */
  readonly onApply: (values: FilterOptionValues) => void;
}

/**
 * «Opciones de búsqueda» de una lista de MDM cuyos filtros son elecciones simples (UI-MDM-001 §5.4): el mismo
 * `AdvancedSearchFrame` que Organizaciones, con un campo por filtro del contrato y, si la lista lo pide, el texto. Todo se
 * aplica junto al pulsar «Buscar»; la X, «Cancelar» y `Escape` cierran sin aplicar ni consultar (ADR-0283). Se monta de
 * nuevo en cada apertura (`useAdvancedSearch`), con lo aplicado como borrador.
 */
export function FilterOptionsDialog({ open, onClose, compact, text, fields, initial, empty, onApply }: Props) {
  const id = useId();
  const formId = `${id}-formulario`;
  const textId = `${id}-texto`;
  const [draft, setDraft] = useState<FilterOptionValues>(initial);
  const [textError, setTextError] = useState<string | undefined>(undefined);
  const set = (key: string, value: string | boolean): void => setDraft((current) => ({ ...current, [key]: value }));

  function submit(): void {
    const written = optionText(draft, 'text').trim();
    const reason = text === undefined || written === '' ? null : text.validate(written);
    if (reason !== null) {
      setTextError(reason);
      document.getElementById(textId)?.focus();
      return;
    }
    onApply({ ...draft, text: written });
  }

  return (
    <AdvancedSearchFrame
      open={open}
      onClose={onClose}
      variant={compact ? 'bottom-sheet' : 'basic'}
      title={FILTER_OPTIONS_TEXTS.title}
      formId={formId}
      submitLabel={FILTER_OPTIONS_TEXTS.submit}
      resetLabel={FILTER_OPTIONS_TEXTS.reset}
      onReset={() => {
        setDraft(empty);
        setTextError(undefined);
      }}
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-6 pt-2"
      >
        {text !== undefined && (
          <TextField
            fieldId={textId}
            label={text.label}
            {...(text.help === undefined ? {} : { help: text.help })}
            error={textError}
            value={optionText(draft, 'text')}
            maxLength={text.maxLength}
            autoComplete="off"
            data-autofocus=""
            onChange={(event) => {
              set('text', event.target.value);
              setTextError(undefined);
            }}
          />
        )}
        {fields.map((field) =>
          field.kind === 'text' ? (
            <TextField
              key={field.id}
              label={field.label}
              {...(field.help === undefined ? {} : { help: field.help })}
              value={optionText(draft, field.id)}
              maxLength={field.maxLength}
              autoComplete="off"
              onChange={(event) => set(field.id, event.target.value)}
            />
          ) : field.kind === 'select' ? (
            <SelectField
              key={field.id}
              label={field.label}
              {...(field.help === undefined ? {} : { help: field.help })}
              options={field.options}
              emptyText={field.emptyText}
              value={optionText(draft, field.id)}
              onChange={(event) => set(field.id, event.target.value)}
            />
          ) : (
            <Checkbox
              key={field.id}
              label={field.label}
              {...(field.description === undefined ? {} : { description: field.description })}
              checked={optionFlag(draft, field.id)}
              onChange={(checked) => set(field.id, checked)}
            />
          ),
        )}
      </form>
    </AdvancedSearchFrame>
  );
}
