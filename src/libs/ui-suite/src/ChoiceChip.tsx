/* eslint-disable jsx-a11y/no-noninteractive-element-to-interactive-role -- patrón de menú del APG: ul con role menu y li con role none; no hay elemento nativo equivalente */
import { chipHeightClass } from './FilterChip.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { foldSearchText } from '@suite/locale';
import { useDisclosure } from './use-disclosure.ts';
import { useEffect, useRef, type KeyboardEvent } from 'react';

/** Pausa tras la que la escritura anticipada empieza de nuevo (APG: ~1 s). */
const TYPEAHEAD_RESET_MS = 800;

/** Un carácter imprimible escribe; el espacio solo si ya hay texto (si no, activa la opción enfocada). */
function isTypedCharacter(event: KeyboardEvent<HTMLUListElement>, hasText: boolean): boolean {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && (event.key !== ' ' || hasText);
}

/** Enfoca la opción que empieza como `needle`. Con una sola letra recorre las que empiezan igual; con más, parte de la actual. */
function focusTyped(items: readonly HTMLElement[], index: number, needle: string): void {
  const start = needle.length === 1 ? index + 1 : Math.max(index, 0);
  for (let offset = 0; offset < items.length; offset += 1) {
    const candidate = items[(start + offset) % items.length];
    if (candidate !== undefined && foldSearchText(candidate.textContent).startsWith(needle)) {
      candidate.focus();
      return;
    }
  }
}

export interface ChoiceOption {
  readonly id: string;
  readonly name: string;
}

interface Props {
  readonly label: string;
  readonly options: readonly ChoiceOption[];
  /** Opción elegida; `null`, la de sin filtro. */
  readonly value: string | null;
  /** Primera opción del menú, la de sin filtro: «Todos los roles». */
  readonly anyText: string;
  readonly onChange: (value: string | null) => void;
}

/**
 * Filter chip de selección única con menú (UI-MDM-001 §5.1, D-050): 32 dp visibles y objetivo táctil de 48 dp
 * (`target-48`). Sin filtro muestra solo su etiqueta; aplicado, `secondary-container` con `check` y el valor. Menú
 * del APG con `menuitemradio`: el foco entra en la opción elegida, flechas, Inicio y Fin se mueven, `Escape` cierra
 * y devuelve el foco al chip. Escribir las primeras letras salta a la opción que empieza así (escritura anticipada
 * del APG, para menús largos como el de países). El chip y el menú se acortan con puntos suspensivos si no caben
 * (WCAG 1.4.10): el nombre accesible sigue siendo el texto completo. Para varias a la vez, `FilterChip`.
 */
export function ChoiceChip({ label, options, value, anyText, onChange }: Props) {
  const { open, toggle, close, pinContainer, pinButton, panelId, onKeyDown } = useDisclosure();
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef<{ text: string; timer: number | undefined }>({ text: '', timer: undefined });
  const chosen = value === null ? undefined : options.find((option) => option.id === value);
  const rows: readonly ChoiceOption[] = [{ id: '', name: anyText }, ...options];

  useEffect(() => {
    if (open) (list.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? list.current?.querySelector<HTMLElement>('[role="menuitemradio"]'))?.focus();
  }, [open]);

  function move(event: KeyboardEvent<HTMLUListElement>): void {
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
    const index = items.findIndex((element) => element === document.activeElement);
    const destination: Record<string, number> = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    const next = destination[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items[next]?.focus();
      return;
    }
    // Escritura anticipada: salta a la opción que empieza como lo escrito; la pausa borra el texto.
    if (!isTypedCharacter(event, typed.current.text !== '')) return;
    event.preventDefault();
    window.clearTimeout(typed.current.timer);
    typed.current.text += event.key;
    typed.current.timer = window.setTimeout(() => {
      typed.current.text = '';
    }, TYPEAHEAD_RESET_MS);
    focusTyped(items, index, foldSearchText(typed.current.text));
  }

  return (
    <div ref={pinContainer} role="presentation" className="relative max-w-full shrink-0" onKeyDown={onKeyDown}>
      <button
        ref={pinButton}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className={joinClasses(
          'state-layer target-48 inline-flex max-w-full cursor-pointer items-center gap-2 rounded-sm pr-2 text-label-large whitespace-nowrap',
          chipHeightClass(32),
          chosen === undefined ? 'border border-outline pl-4 text-on-surface-variant' : 'bg-secondary-container pl-2 text-on-secondary-container',
        )}
      >
        {chosen !== undefined && <Icon name="check" className="size-4.5 shrink-0" />}
        <span className="min-w-0 truncate">{chosen === undefined ? label : `${label}: ${chosen.name}`}</span>
        <Icon name="expand_more" className="size-4.5 shrink-0" />
      </button>
      {open && (
        <ul
          ref={list}
          id={panelId}
          role="menu"
          aria-label={label}
          onKeyDown={move}
          className="absolute top-full left-0 z-30 mt-1 max-h-96 menu-max-width min-w-56 overflow-y-auto rounded-xs bg-surface-container py-2 shadow-level-2"
        >
          {rows.map((row) => {
            const checked = (row.id === '' ? null : row.id) === (chosen === undefined ? null : chosen.id);
            return (
              <li key={row.id} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  tabIndex={-1}
                  onClick={() => {
                    onChange(row.id === '' ? null : row.id);
                    close();
                  }}
                  className="state-layer flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left text-label-large whitespace-nowrap text-on-surface"
                >
                  <span className="flex size-5 shrink-0 items-center justify-center">{checked && <Icon name="check" className="size-5" />}</span>
                  <span className="min-w-0 truncate">{row.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface InputChipProps {
  /** Texto del chip: el criterio aplicado («PE-RUC 20100412447»). */
  readonly label: string;
  readonly icon?: IconName;
  /** Nombre accesible de quitarlo: «Quitar PE-RUC 20100412447». */
  readonly removeLabel: string;
  readonly onRemove: () => void;
}

/**
 * Input chip de M3 para un criterio aplicado que no es un filtro de la línea (p. ej. la búsqueda exacta elegida en la
 * barra): 32 dp visibles, `secondary-container`, y el botón de quitar con objetivo táctil de 48 dp (`target-48`).
 */
export function InputChip({ label, icon, removeLabel, onRemove }: InputChipProps) {
  return (
    <span className="inline-flex h-chip shrink-0 items-center gap-1 rounded-sm bg-secondary-container pl-3 text-label-large text-on-secondary-container">
      {icon !== undefined && <Icon name={icon} className="size-4.5" />}
      {label}
      <button
        type="button"
        aria-label={removeLabel}
        onClick={onRemove}
        className="state-layer-icon target-48 inline-flex size-8 cursor-pointer items-center justify-center rounded-full"
      >
        <Icon name="close" className="size-4.5" />
      </button>
    </span>
  );
}
