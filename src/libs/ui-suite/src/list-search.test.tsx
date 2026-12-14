import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListSearchBar, type ListSearchMatches } from './patterns/ListSearchBar.tsx';
import { parseRecentSearches, withRecentSearch } from './recent-searches.ts';
import { matchesSearchText } from '@suite/locale';
import { WIDTHS, setWidth } from './testing/viewport.ts';
import { Checkbox } from './Checkbox.tsx';
import { ToggleChip } from './ToggleChip.tsx';

const KEY = 'prueba.recientes';

afterEach(() => window.sessionStorage.clear());

describe('búsquedas recientes', () => {
  it('lee de sessionStorage solo textos válidos, sin repetir y hasta el límite', () => {
    expect(parseRecentSearches(null, 5)).toEqual([]);
    expect(parseRecentSearches('{roto', 5)).toEqual([]);
    expect(parseRecentSearches('{"a":1}', 5)).toEqual([]);
    expect(parseRecentSearches(JSON.stringify([' callao ', 1, '', 'callao', 'x'.repeat(201), 'paita', 'lima']), 2)).toEqual(['callao', 'paita']);
  });

  it('pone la nueva primero sin repetirla aunque cambien las mayúsculas', () => {
    expect(withRecentSearch(['Paita', 'Callao'], 'callao', 5)).toEqual(['callao', 'Paita']);
    expect(withRecentSearch(['a', 'b'], 'c', 2)).toEqual(['c', 'a']);
    expect(withRecentSearch(['a'], '   ', 2)).toEqual(['a']);
  });

  it('compara sin tildes ni mayúsculas en cualquiera de los valores', () => {
    expect(matchesSearchText('peru', 'PE', 'Perú')).toBe(true);
    expect(matchesSearchText('dire', 'BL-DIRECTO', null)).toBe(true);
    expect(matchesSearchText('xyz', 'Perú', undefined)).toBe(false);
    expect(matchesSearchText('  ', 'cualquiera')).toBe(true);
  });
});

describe('ListSearchBar', () => {
  it('es un combobox con search view: sin texto ofrece las recientes y elegir una la vuelve a buscar', async () => {
    window.sessionStorage.setItem(KEY, JSON.stringify(['Callao']));
    const onSearch = vi.fn();
    const user = userEvent.setup();
    setWidth(WIDTHS.expanded);
    render(<ListSearchBar label="Buscar puertos" value="" onSearch={onSearch} recentKey={KEY} />);
    await user.click(screen.getByRole('combobox', { name: 'Buscar puertos' }));
    expect(screen.getByRole('heading', { name: 'Búsquedas recientes' })).toBeVisible();
    await user.click(screen.getByRole('option', { name: 'Callao' }));
    expect(onSearch).toHaveBeenCalledWith('Callao');
  });

  it('Intro busca el texto, no al teclear, y lo guarda en las recientes de esa lista', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    setWidth(WIDTHS.expanded);
    render(<ListSearchBar label="Buscar" value="" onSearch={onSearch} recentKey={KEY} />);
    const bar = screen.getByRole('combobox', { name: 'Buscar' });
    await user.type(bar, 'paita');
    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getByRole('option', { name: 'Buscar «paita»' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(onSearch).toHaveBeenCalledWith('paita');
    expect(JSON.parse(window.sessionStorage.getItem(KEY) ?? '[]')).toEqual(['paita']);
  });

  it('«Borrar recientes» vacía la lista y el almacén', async () => {
    window.sessionStorage.setItem(KEY, JSON.stringify(['Callao']));
    const user = userEvent.setup();
    setWidth(WIDTHS.expanded);
    render(<ListSearchBar label="Buscar" value="" onSearch={vi.fn()} recentKey={KEY} />);
    await user.click(screen.getByRole('combobox', { name: 'Buscar' }));
    await user.click(screen.getByRole('button', { name: 'Borrar recientes' }));
    expect(screen.queryByRole('option', { name: 'Callao' })).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('un texto que no vale no se busca: la vista sigue abierta con el motivo como error', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    setWidth(WIDTHS.expanded);
    render(<ListSearchBar label="Buscar" value="" onSearch={onSearch} recentKey={KEY} validate={(text) => (text.length < 3 ? 'Escribe al menos 3 caracteres.' : null)} />);
    const bar = screen.getByRole('combobox', { name: 'Buscar' });
    await user.type(bar, 'ca');
    expect(screen.queryByRole('option', { name: 'Buscar «ca»' })).not.toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(onSearch).not.toHaveBeenCalled();
    expect(screen.getByText('Escribe al menos 3 caracteres.', { selector: '.text-error' })).toBeVisible();
  });

  it('ofrece las coincidencias de la pantalla bajo «Buscar «…»» o, si lo pide, la primera resaltada delante', async () => {
    const open = vi.fn();
    const matches = (preferFirst: boolean) => (): ListSearchMatches => ({ items: [{ id: 'PECLL', label: 'PECLL', supportText: 'Callao', barText: 'PECLL', onSelect: open }], preferFirst });
    const user = userEvent.setup();
    setWidth(WIDTHS.expanded);
    const { rerender } = render(<ListSearchBar label="Buscar" value="" onSearch={vi.fn()} recentKey={KEY} matches={matches(false)} />);
    const bar = screen.getByRole('combobox', { name: 'Buscar' });
    await user.type(bar, 'PEC');
    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Buscar «PEC»', 'PECLLCallao']);
    rerender(<ListSearchBar label="Buscar" value="" onSearch={vi.fn()} recentKey={KEY} matches={matches(true)} />);
    await user.type(bar, 'L');
    expect(screen.getByRole('option', { name: /^PECLL/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('en compact abre la vista a pantalla completa', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    setWidth(WIDTHS.compact);
    render(<ListSearchBar label="Buscar" placeholder="Código o nombre" value="" onSearch={onSearch} recentKey={KEY} />);
    await user.click(screen.getByRole('button', { name: /^Buscar\./ }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar' }), 'acme{Enter}');
    expect(onSearch).toHaveBeenCalledWith('acme');
  });
});

describe('ToggleChip', () => {
  it('es un conmutador con su estado en aria-pressed', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<ToggleChip label="Pendientes" selected={false} onChange={onChange} />);
    const chip = screen.getByRole('button', { name: 'Pendientes' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await user.click(chip);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<ToggleChip label="Pendientes" selected onChange={onChange} />);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Checkbox con la etiqueta oculta', () => {
  it('la etiqueta sigue siendo el nombre accesible y el objetivo mide 48 dp', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<Checkbox hideLabel label="Elegir DV" checked={false} onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Elegir DV' });
    expect(screen.getByText('Elegir DV')).toHaveClass('sr-only');
    expect(box.closest('label')).toHaveClass('size-12');
    await user.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
