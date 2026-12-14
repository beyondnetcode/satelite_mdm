import { useState, type KeyboardEvent } from 'react';
import type { SearchBarProps, SearchSuggestion, SearchSuggestions } from './search-bar-types.ts';

/** Siguiente sugerencia al pulsar una flecha: sin ninguna activa, la primera o la última; da la vuelta. */
function nextIndex(active: number | null, step: 1 | -1, length: number): number {
  if (active === null) return step === 1 ? 0 : length - 1;
  return (active + step + length) % length;
}

/** Lo que se ofrece con la lista abierta: la search view sugiere también sin texto; la barra simple, solo con texto. */
function suggestionsFor(suggest: SearchBarProps['suggest'], open: boolean, searchView: boolean, trimmed: string): SearchSuggestions | null {
  if (suggest === undefined || !open) return null;
  return searchView || trimmed !== '' ? suggest(trimmed) : null;
}

/** La sugerencia activa: la movida con las flechas o, sin mover, la resaltada de las sugerencias. */
function activeOf(suggestions: SearchSuggestions | null, moved: number | null | undefined): { readonly active: number | null; readonly activeItem: SearchSuggestion | undefined } {
  const items = suggestions?.items ?? [];
  const active = moved === undefined ? (suggestions?.highlighted ?? null) : moved;
  return { active, activeItem: active === null ? undefined : items[Math.min(active, items.length - 1)] };
}

/** Estado del combobox: texto escrito, lista abierta, sugerencia activa y lo que hacen las teclas. */
export function useSearchCombobox(props: SearchBarProps, alwaysOpen: boolean) {
  const { value, suggest, onType, onSearch } = props;
  const searchView = props.searchView === true;
  const nested = props.nested === true;
  const [typed, setTyped] = useState(value);
  const [previous, setPrevious] = useState(value);
  const [isOpen, setOpen] = useState(false);
  // `undefined`: sin mover con las flechas, manda la resaltada de las sugerencias (pueden llegar después, con un catálogo).
  const [moved, setMoved] = useState<number | null | undefined>(undefined);
  // Si la URL cambia desde fuera (p. ej. «Limpiar filtros»), el campo la sigue.
  if (value !== previous) {
    setPrevious(value);
    setTyped(value);
  }
  const open = isOpen || alwaysOpen;
  const trimmed = typed.trim();
  const suggestions = suggestionsFor(suggest, open, searchView, trimmed);
  const items = suggestions?.items ?? [];
  const { active, activeItem } = activeOf(suggestions, moved);

  function write(text: string): void {
    setTyped(text);
    setMoved(undefined);
    onType?.(text.trim());
  }

  function show(next: boolean): void {
    setOpen(next);
    setMoved(undefined);
  }

  function choose(item: SearchSuggestion): void {
    write(item.barText);
    show(false);
    item.onSelect();
  }

  /** Intro: lanza la sugerencia activa o busca el texto; devuelve si la búsqueda terminó (la vista se cierra). */
  function submit(): boolean {
    if (activeItem !== undefined) {
      choose(activeItem);
      return true;
    }
    const outcome = onSearch(trimmed);
    if (outcome === 'rejected') {
      show(true);
      return false;
    }
    if (outcome === 'cleared') write('');
    show(false);
    return true;
  }

  function onArrow(step: 1 | -1): void {
    if (!open) show(true);
    else if (items.length > 0) setMoved(nextIndex(active, step, items.length));
  }

  /** Primer Escape: cierra la lista. Segundo, ya cerrada: vacía el campo (APG). Dentro del diálogo lo atiende el diálogo. */
  function onEscape(event: KeyboardEvent<HTMLInputElement>): void {
    if (alwaysOpen || (!open && typed === '')) return;
    event.preventDefault();
    event.stopPropagation();
    if (searchView ? open : items.length > 0) show(false);
    else write('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (nested && event.key === 'Enter') {
      event.preventDefault();
      submit();
    }
    if (suggest === undefined) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      onArrow(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Escape') onEscape(event);
  }

  return { typed, trimmed, write, show, choose, submit, open, suggestions, items, activeItem, onKeyDown };
}

export type Combobox = ReturnType<typeof useSearchCombobox>;
