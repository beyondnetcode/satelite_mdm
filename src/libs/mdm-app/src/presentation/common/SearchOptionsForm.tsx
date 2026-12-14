import { AdvancedSearchFrame, TextField } from '@suite/ui';
import { useId, useState, type ReactNode } from 'react';

/** Los textos de «Opciones de búsqueda»: cada catálogo los tiene en su `texts.ts`. */
export interface SearchOptionsTexts {
  readonly searchOptions: string;
  readonly searchSubmit: string;
  readonly reset: string;
  readonly textField: string;
  readonly textFieldHelp: string;
  readonly textTooShort: string;
}

/** Lo que el formulario entrega a los campos propios de cada catálogo. */
export interface SearchOptionsFields<Draft> {
  readonly draft: Draft;
  readonly change: (patch: Partial<Draft>) => void;
  /** El id de un campo del formulario: `fieldId('naviera')`. */
  readonly fieldId: (name: string) => string;
  /** Cambia al restablecer: los combobox, que guardan su propio texto, la usan como `key` para volver a montarse. */
  readonly pickerKey: number;
}

interface Props<Draft extends { readonly text: string }> {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly compact: boolean;
  readonly texts: SearchOptionsTexts;
  /** El borrador al abrir: la búsqueda vigente. */
  readonly initial: Draft;
  /** El borrador de «Restablecer». */
  readonly empty: Draft;
  readonly normalize: (text: string) => string;
  /** Si el texto ya normalizado no alcanza para buscar; `null` si alcanza. */
  readonly textIssue: (text: string) => unknown;
  /** «Buscar» con el borrador y el texto normalizado (`null` si quedó vacío). */
  readonly onApply: (draft: Draft, text: string | null) => void;
  readonly children: (fields: SearchOptionsFields<Draft>) => ReactNode;
}

/**
 * «Opciones de búsqueda» común de las listas de MDM (UI-MDM-001 §5.2): el texto con su largo mínimo y los campos propios del
 * catálogo, aplicados juntos al pulsar «Buscar». La X, «Cancelar» y `Escape` cierran sin aplicar ni consultar
 * (`AdvancedSearchFrame`). Se monta de nuevo en cada apertura, con la búsqueda vigente como borrador.
 */
export function SearchOptionsForm<Draft extends { readonly text: string }>({ open, onClose, compact, texts: T, initial, empty, normalize, textIssue, onApply, children }: Props<Draft>) {
  const id = useId();
  const formId = `${id}-formulario`;
  const [draft, setDraft] = useState<Draft>(initial);
  const [textError, setTextError] = useState<string | undefined>(undefined);
  const [pickerKey, setPickerKey] = useState(0);
  const change = (patch: Partial<Draft>): void => setDraft((current) => ({ ...current, ...patch }));

  function submit(): void {
    const text = normalize(draft.text);
    if (textIssue(text) !== null) {
      setTextError(T.textTooShort);
      document.getElementById(`${id}-texto`)?.focus();
      return;
    }
    onApply(draft, text === '' ? null : text);
  }

  return (
    <AdvancedSearchFrame
      open={open}
      onClose={onClose}
      variant={compact ? 'bottom-sheet' : 'basic'}
      title={T.searchOptions}
      formId={formId}
      submitLabel={T.searchSubmit}
      resetLabel={T.reset}
      onReset={() => {
        setDraft(empty);
        setTextError(undefined);
        setPickerKey((key) => key + 1);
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
        <TextField
          fieldId={`${id}-texto`}
          label={T.textField}
          help={T.textFieldHelp}
          error={textError}
          value={draft.text}
          maxLength={100}
          autoComplete="off"
          data-autofocus=""
          onChange={(event) => {
            change({ text: event.target.value } as Partial<Draft>);
            setTextError(undefined);
          }}
        />
        {children({ draft, change, fieldId: (name) => `${id}-${name}`, pickerKey })}
      </form>
    </AdvancedSearchFrame>
  );
}
