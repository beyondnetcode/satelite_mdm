import { useMemo, useState, type ChangeEvent, type KeyboardEvent, type RefObject } from 'react';
import { foldSearchText } from '@suite/locale';
import type { SelectOption } from './Fields.tsx';
import type { MasterDataComboboxProps } from './master-data-combobox.tsx';
import { announceFieldEdited } from './patterns/ErrorSummary.tsx';
import { matchesSearched } from './use-master-data-search.ts';
import { UI_TEXTS } from './ui-texts.ts';


export interface ComboboxState {
  readonly chosen: string;
  readonly chosenName: string;
  readonly typed: string | null;
  readonly open: boolean;
  readonly active: number;
  readonly rows: readonly SelectOption[];
  readonly setActive: (index: number) => void;
  readonly choose: (option: SelectOption) => void;
  readonly openPanel: () => void;
  readonly close: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly onInput: (event: ChangeEvent<HTMLInputElement>) => void;
}

type StateInput = Pick<MasterDataComboboxProps, 'options' | 'value' | 'defaultValue' | 'onValueChange' | 'required' | 'loading' | 'disabled' | 'mode' | 'onTextChange' | 'matchedIds'>;

/** Tecla → nuevo índice activo de la lista abierta (`null`: la tecla no mueve). */
function nextActive(key: string, active: number, last: number): number | null {
  if (key === 'ArrowDown') return Math.min(active + 1, last);
  if (key === 'ArrowUp') return Math.max(active - 1, 0);
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return null;
}

/** Lo que muestra la lista: las opciones que casan con lo escrito y, en un campo opcional sin texto, «Sin selección» delante. */
function rowsFor(filtered: readonly SelectOption[], required: boolean, typed: string | null): readonly SelectOption[] {
  return required || (typed ?? '') !== '' ? filtered : [{ id: '', name: UI_TEXTS.noSelection }, ...filtered];
}

/** Estado y teclado del combobox (APG): flechas, Inicio y Fin, `Enter` elige, `Escape` cierra. */
export function useComboboxState(input: StateInput, entry: RefObject<HTMLInputElement | null>): ComboboxState {
  const { options, value, defaultValue = '', onValueChange, required = false, loading = false, disabled = false, mode, onTextChange, matchedIds } = input;
  const [internal, setInternal] = useState(defaultValue);
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = value ?? internal;
  const chosenName = options.find((o) => o.id === chosen)?.name ?? '';
  const filtered = useMemo(() => {
    const searched = foldSearchText(typed ?? '');
    return options.filter((o) => matchesSearched(o, searched, matchedIds, [o.name]));
  }, [options, typed, matchedIds]);
  const rows = rowsFor(filtered, required, typed);

  function choose(option: SelectOption): void {
    setInternal(option.id);
    onValueChange?.(option.id);
    announceFieldEdited(entry.current);
    setTyped(null);
    setOpen(false);
  }

  function openPanel(): void {
    if (loading || disabled || (mode === 'autocomplete' && (typed ?? '').trim() === '')) return;
    setOpen(true);
    setActive(Math.max(rows.findIndex((f) => f.id === chosen), 0));
  }

  function close(): void {
    setOpen(false);
    setTyped(null);
  }

  /** Flechas, Inicio y Fin con la lista abierta; con ella cerrada, solo las flechas la abren. Devuelve si la tecla movió. */
  function onMoveKey(event: KeyboardEvent<HTMLInputElement>): boolean {
    const moved = nextActive(event.key, active, rows.length - 1);
    if (moved === null || !(event.key === 'ArrowDown' || event.key === 'ArrowUp' || open)) return false;
    event.preventDefault();
    if (open) setActive(moved);
    else openPanel();
    return true;
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (onMoveKey(event)) return;
    if (!open || (event.key !== 'Enter' && event.key !== 'Escape')) return;
    event.preventDefault();
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    const option = rows[active];
    if (option !== undefined) choose(option);
  }

  function onInput(event: ChangeEvent<HTMLInputElement>): void {
    const next = event.target.value;
    const empty = next.trim() === '';
    setTyped(next);
    setOpen(mode === 'select' || !empty);
    setActive(0);
    // Un texto con sugerencias que se borra quita el valor.
    if (mode === 'autocomplete' && empty && chosen !== '') choose({ id: '', name: '' });
    onTextChange?.(next);
  }

  return { chosen, chosenName, typed, open, active, rows, setActive, choose, openPanel, close, onKeyDown, onInput };
}
