/* eslint-disable jsx-a11y/no-noninteractive-element-to-interactive-role -- patrón de menú del APG: ul con role menu y li con role none; no hay elemento nativo equivalente */
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { moveMenuFocus } from './menu-focus.ts';
import { useDisclosure } from './use-disclosure.ts';

interface SelectionMenuProps<T extends string | number> {
  /** Nombre accesible del botón: «Filas por página». */
  readonly label: string;
  readonly options: readonly T[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly className?: string;
}

/**
 * Menú desplegable de una sola elección («Filas por página»): botón de texto con el valor y su menú de
 * opciones (`menuitemradio`). Mismo patrón de teclado que `ActionMenu`.
 */
export function SelectionMenu<T extends string | number>({ label, options, value, onChange, className }: SelectionMenuProps<T>) {
  const { open, toggle, close, pinContainer, pinButton, panelId, onKeyDown } = useDisclosure();
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  function move(event: KeyboardEvent<HTMLUListElement>): void {
    moveMenuFocus(event, [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]);
  }

  return (
    <div ref={pinContainer} role="presentation" className={joinClasses('relative', className)} onKeyDown={onKeyDown}>
      <button
        ref={pinButton}
        type="button"
        aria-label={`${label}: ${value}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className="state-layer target-48 inline-flex h-10 cursor-pointer items-center gap-1 rounded-xs px-3 text-body-medium text-on-surface tabular-nums"
      >
        {value}
        <Icon name="expand_more" className="size-5 text-on-surface-variant" />
      </button>
      {open && (
        // El teclado se resuelve en cada elemento; este manejador solo mueve el foco entre ellos.
        <ul
          ref={list}
          id={panelId}
          role="menu"
          aria-label={label}
          onKeyDown={move}
          className="absolute right-0 bottom-full z-40 mb-1 min-w-24 rounded-xs bg-surface-container py-2 shadow-level-2"
        >
          {options.map((option) => (
            <li key={option} role="none">
              <button
                type="button"
                role="menuitemradio"
                aria-checked={option === value}
                tabIndex={-1}
                onClick={() => {
                  onChange(option);
                  close();
                }}
                className="state-layer flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left text-label-large text-on-surface tabular-nums"
              >
                <span className="flex size-5 items-center justify-center">{option === value && <Icon name="check" className="size-5" />}</span>
                {option}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
