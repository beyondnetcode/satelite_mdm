import { IconButton } from './Button.tsx';
import { FieldError } from './FieldError.tsx';
import type { FieldLabelLayout } from './field-density.ts';
import { RequiredMark } from './Fields.tsx';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import type { MasterDataComboboxProps } from './master-data-combobox.tsx';
import { UI_TEXTS } from './ui-texts.ts';

/* Piezas del campo de un maestro (`master-data-combobox.tsx`) alrededor del texto: etiqueta, controles finales y apoyo. */

interface FieldLabelProps {
  readonly htmlFor: string;
  readonly label: string;
  readonly rest: string | undefined;
  readonly suffix: string | undefined;
  readonly required: boolean;
  readonly layout: FieldLabelLayout;
}

/** La etiqueta sobre el borde del campo: nombre, resto, sufijo para lectores y «(obligatorio)», cada uno con su clase. */
export function FieldLabel({ htmlFor, label, rest, suffix, required, layout }: FieldLabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      className={joinClasses(
        'pointer-events-none absolute inset-x-3 -top-2 z-10 flex text-body-small text-on-surface-variant peer-focus:text-primary peer-disabled:text-on-surface/38 peer-aria-invalid:text-error',
        layout.label,
      )}
    >
      <span className="pointer-events-auto min-w-0 truncate bg-(--field-background) px-1">
        {label}
        {rest !== undefined && (
          <>
            {' '}
            <span className={layout.rest}>{rest}</span>
          </>
        )}
        {suffix !== undefined && (
          <>
            {' '}
            <span className={layout.suffix}>{suffix}</span>
          </>
        )}
        <RequiredMark required={required} className={layout.mark} />
      </span>
    </label>
  );
}

interface TrailingControlsProps {
  readonly props: MasterDataComboboxProps;
  readonly open: boolean;
  readonly withSearch: boolean;
  readonly onSearch: () => void;
}

/** La flecha del menú (solo en `select`) y el botón de la búsqueda ampliada (`manage_search`). */
export function TrailingControls({ props, open, withSearch, onSearch }: TrailingControlsProps) {
  const { mode, label, labelRest, labelSuffix } = props;
  const disabled = props.disabled === true;
  const spoken = [label, labelRest, labelSuffix].filter((part) => part !== undefined).join(' ');
  return (
    <>
      {mode === 'select' && (
        <Icon
          name="expand_more"
          className={joinClasses(
            'pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 transition-transform',
            disabled ? 'text-on-surface/38' : 'text-on-surface-variant',
            open && 'rotate-180',
          )}
        />
      )}
      {withSearch && (
        // `manage_search` (UI-SUITE-001 §4.4, PS-09): el «···» no decía qué hacía y se confundía con un menú de acciones.
        <IconButton
          aria-label={UI_TEXTS.masterSearch.openFromField(spoken)}
          aria-haspopup="dialog"
          disabled={disabled || props.loading === true}
          onClick={onSearch}
          className={joinClasses('absolute top-1/2 z-10 -translate-y-1/2', mode === 'autocomplete' ? 'right-1' : 'right-10')}
        >
          <Icon name="manage_search" />
        </IconButton>
      )}
    </>
  );
}

interface SupportingTextsProps {
  readonly id: string;
  readonly errorMessage: string | undefined;
  readonly help: string | undefined;
  readonly helpHidden: boolean;
}

/** El error (si lo hay, es el texto de apoyo que se anuncia) y la ayuda, visible o solo para lectores de pantalla. */
export function SupportingTexts({ id, errorMessage, help, helpHidden }: SupportingTextsProps) {
  return (
    <>
      {errorMessage !== undefined && <FieldError id={id} message={errorMessage} />}
      {help !== undefined && (
        <p id={errorMessage === undefined ? id : undefined} className={helpHidden ? 'sr-only' : 'px-4 text-body-small text-on-surface-variant'}>
          {help}
        </p>
      )}
    </>
  );
}
