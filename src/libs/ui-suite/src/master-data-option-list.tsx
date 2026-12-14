/* eslint-disable jsx-a11y/no-noninteractive-element-to-interactive-role -- patrón combobox del APG: la lista es un ul con role listbox y options; no hay elemento nativo equivalente con filtrado */
import { useRef, type CSSProperties, type RefObject } from 'react';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { revealWhenShown } from './reveal.tsx';
import { useAnchoredPopover } from './use-anchored-popover.ts';
import type { ComboboxState } from './use-master-data-combobox.ts';

/** Alto máximo de la lista (240 px, `max-h-60`) y margen con el borde de la ventana. */
const LIST_MAX_HEIGHT = 240;
const LIST_MARGIN = 8;

/** La lista va debajo del campo y de su ancho; su alto, el que quede hasta el borde de la ventana (mínimo 96 px). */
function placeBelow(field: DOMRect): CSSProperties {
  const room = window.innerHeight - field.bottom - LIST_MARGIN - 4;
  return { position: 'fixed', top: field.bottom + 4, left: field.left, right: 'auto', bottom: 'auto', width: field.width, maxHeight: Math.max(96, Math.min(LIST_MAX_HEIGHT, room)), margin: 0 };
}

interface OptionListProps {
  readonly id: string;
  readonly label: string;
  readonly anchor: RefObject<HTMLInputElement | null>;
  readonly state: ComboboxState;
  readonly emptyText: string;
}

/**
 * La lista flota en la capa superior (`popover`), siempre debajo del campo y de su ancho: no empuja a los hermanos ni
 * desplaza el diálogo que la contiene, y ningún contenedor la recorta. Sigue al campo al desplazar. Sin la API Popover
 * (jsdom) se pinta debajo del campo dentro de su caja.
 */
export function OptionList({ id, label, anchor, state, emptyText }: OptionListProps) {
  const list = useRef<HTMLUListElement>(null);
  const floating = useAnchoredPopover(anchor, list, placeBelow, { open: true, withoutTopLayer: revealWhenShown });
  const { rows, active, chosen, setActive, choose } = state;
  return (
    // `mousedown` evita que el campo pierda el foco (y restaure el texto) antes de elegir.
    <ul
      ref={list}
      id={`${id}-lista`}
      role="listbox"
      aria-label={label}
      popover="manual"
      style={floating}
      className={joinClasses(
        'overflow-y-auto rounded-xs border-0 bg-surface-container py-2 text-on-surface shadow-level-2',
        floating === undefined && 'absolute top-full left-0 z-30 mt-1 max-h-60 w-max max-w-80 min-w-full',
      )}
    >
      {rows.length === 0 && <li className="px-4 py-3 text-body-medium text-on-surface-variant">{emptyText}</li>}
      {rows.map((option, index) => (
        // Las opciones se manejan desde el campo (`aria-activedescendant`); el ratón solo las elige.
        <li
          key={option.id === '' ? 'vacia' : option.id}
          id={`${id}-opcion-${index}`}
          role="option"
          tabIndex={-1}
          aria-selected={option.id === chosen}
          onMouseDown={(event) => {
            event.preventDefault();
            choose(option);
          }}
          onMouseEnter={() => setActive(index)}
          className={joinClasses(
            // Un nombre largo se parte en varias líneas: relleno vertical para que no se pegue a la opción vecina.
            'flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 text-body-large text-on-surface',
            index === active && 'bg-on-surface/8',
            option.id === '' && 'text-on-surface-variant',
          )}
        >
          <span className="flex size-5 shrink-0 items-center justify-center">{option.id === chosen && option.id !== '' && <Icon name="check" className="size-5" />}</span>
          {option.name}
        </li>
      ))}
    </ul>
  );
}
