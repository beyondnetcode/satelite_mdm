import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChoiceChip, InputChip } from './ChoiceChip.tsx';
import { Button } from './Button.tsx';
import { FilterChip, filterChipStyles } from './FilterChip.tsx';
import { SearchBar, type SearchOutcome, type SearchSuggestions } from './SearchBar.tsx';
import { WIDTHS, setWidth } from './testing/viewport.ts';

function suggestions(onCode: () => void, onText: () => void): (text: string) => SearchSuggestions {
  return (text) => ({
    items: [
      { id: 'codigo', label: `Buscar código ${text}`, icon: 'tag', barText: '', onSelect: onCode },
      { id: 'texto', label: `Buscar «${text}»`, icon: 'search', barText: text, onSelect: onText },
    ],
    highlighted: 0,
  });
}

describe('SearchBar', () => {
  it('sin sugerencias es un searchbox que busca al pulsar Intro', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(<SearchBar label="Buscar" value="" onSearch={onSearch} />);
    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), ' acme {Enter}');
    expect(onSearch).toHaveBeenCalledWith('acme');
  });

  it('con sugerencias: teclear no busca, Intro lanza la resaltada y las flechas cambian cuál', async () => {
    const onSearch = vi.fn();
    const onCode = vi.fn();
    const onText = vi.fn();
    const user = userEvent.setup();
    render(<SearchBar label="Buscar" value="" onSearch={onSearch} suggest={suggestions(onCode, onText)} />);
    const bar = screen.getByRole('combobox', { name: 'Buscar' });
    await user.type(bar, '123');
    expect(onSearch).not.toHaveBeenCalled();
    expect(bar).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('option', { name: 'Buscar código 123' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onText).toHaveBeenCalledTimes(1);
    expect(onCode).not.toHaveBeenCalled();
    expect(bar).toHaveValue('123');
  });

  it('Escape cierra la lista y, ya cerrada, borra lo escrito', async () => {
    const user = userEvent.setup();
    render(<SearchBar label="Buscar" value="" onSearch={vi.fn()} suggest={suggestions(vi.fn(), vi.fn())} />);
    const bar = screen.getByRole('combobox', { name: 'Buscar' });
    await user.type(bar, '123{Escape}');
    expect(bar).toHaveAttribute('aria-expanded', 'false');
    expect(bar).toHaveValue('123');
    await user.keyboard('{Escape}');
    expect(bar).toHaveValue('');
  });

  it('anidada en un formulario: no crea otro form e Intro busca sin enviar el que la contiene', async () => {
    const onSearch = vi.fn();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    const user = userEvent.setup();
    const { container } = render(
      <form onSubmit={onSubmit}>
        <SearchBar nested label="Buscar lugar" value="" onSearch={onSearch} />
      </form>,
    );
    expect(container.querySelectorAll('form')).toHaveLength(1);
    await user.type(screen.getByRole('searchbox', { name: 'Buscar lugar' }), 'Lima{Enter}');
    expect(onSearch).toHaveBeenCalledWith('Lima');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('«Opciones de búsqueda» anuncia los criterios aplicados en su nombre', async () => {
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<SearchBar label="Buscar" value="" onSearch={vi.fn()} options={{ label: 'Opciones de búsqueda, 2 aplicados', applied: 2, expanded: false, onOpen }} />);
    const button = screen.getByRole('button', { name: 'Opciones de búsqueda, 2 aplicados' });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

/** Fuente de una search view neutral al contexto: recientes sin texto y una coincidencia con texto. */
function viewSource(onRecent: () => void): (text: string) => SearchSuggestions {
  return (text) =>
    text === ''
      ? { items: [{ id: 'reciente', label: 'ACME', icon: 'history', barText: 'ACME', onSelect: onRecent }], highlighted: null, title: 'Búsquedas recientes' }
      : { items: [], highlighted: null, title: 'Coincidencias', note: `Sin coincidencias para «${text}».` };
}

describe('SearchBar con search view', () => {
  it('al enfocar ofrece lo que da la pantalla sin texto, con su título, y la región en vivo anuncia la nota', async () => {
    const onRecent = vi.fn();
    const user = userEvent.setup();
    setWidth(WIDTHS.expanded);
    render(<SearchBar searchView label="Buscar" placeholder="Nombre o código" value="" onSearch={vi.fn()} suggest={viewSource(onRecent)} />);
    await user.click(screen.getByRole('combobox', { name: 'Buscar' }));
    expect(screen.getByRole('heading', { name: 'Búsquedas recientes' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'ACME' }));
    expect(onRecent).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('combobox', { name: 'Buscar' })).toHaveValue('ACME');
    await user.type(screen.getByRole('combobox', { name: 'Buscar' }), 'Z');
    expect(screen.getByRole('status')).toHaveTextContent('Sin coincidencias para «ACMEZ».');
  });

  it('«rejected» deja la vista abierta y «cleared» vacía el campo', async () => {
    const outcomes: SearchOutcome[] = ['rejected', 'cleared'];
    const onSearch = vi.fn(() => outcomes.shift());
    const user = userEvent.setup();
    setWidth(WIDTHS.expanded);
    render(<SearchBar searchView label="Buscar" value="" onSearch={onSearch} suggest={viewSource(vi.fn())} />);
    const bar = screen.getByRole('combobox', { name: 'Buscar' });
    await user.type(bar, 'x{Enter}');
    expect(screen.getByRole('heading', { name: 'Coincidencias' })).toBeVisible();
    await user.type(bar, 'y{Enter}');
    expect(onSearch).toHaveBeenLastCalledWith('xy');
    expect(bar).toHaveValue('');
  });

  it('en compact la barra es un botón que abre la vista a pantalla completa', async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    setWidth(WIDTHS.compact);
    render(<SearchBar searchView label="Buscar" placeholder="Nombre o código" value="" onSearch={onSearch} suggest={viewSource(vi.fn())} />);
    await user.click(screen.getByRole('button', { name: /^Buscar\..*Nombre o código/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar' }), 'acme{Enter}');
    expect(onSearch).toHaveBeenCalledWith('acme');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('ChoiceChip e InputChip', () => {
  it('el chip elige una opción con menuitemradio, muestra el valor y devuelve el foco', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<ChoiceChip label="Estado" options={[{ id: 'A', name: 'Activa' }]} value={null} anyText="Todas" onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    const menu = screen.getByRole('menu', { name: 'Estado' });
    expect(within(menu).getByRole('menuitemradio', { name: 'Todas' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(menu).getByRole('menuitemradio', { name: 'Activa' }));
    expect(onChange).toHaveBeenCalledWith('A');
    rerender(<ChoiceChip label="Estado" options={[{ id: 'A', name: 'Activa' }]} value="A" anyText="Todas" onChange={onChange} />);
    expect(screen.getByRole('button', { name: 'Estado: Activa' })).toHaveFocus();
  });

  describe('escritura anticipada del menú (APG, menús largos)', () => {
    const countries = [
      { id: 'AR', name: 'Argentina' },
      { id: 'PE', name: 'Perú' },
      { id: 'PL', name: 'Polonia' },
      { id: 'PT', name: 'Portugal' },
    ];

    it('escribir las primeras letras, sin tildes ni mayúsculas, mueve el foco a la opción que empieza así y no elige ni cierra', async () => {
      const onChange = vi.fn();
      const user = userEvent.setup();
      render(<ChoiceChip label="País" options={countries} value={null} anyText="Todos los países" onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: 'País' }));
      await user.keyboard('PER');
      expect(screen.getByRole('menuitemradio', { name: 'Perú' })).toHaveFocus();
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getByRole('menu', { name: 'País' })).toBeInTheDocument();
    });

    it('seguir escribiendo afina la opción; sin coincidencia el foco no se mueve; Intro elige la enfocada', async () => {
      const onChange = vi.fn();
      const user = userEvent.setup();
      render(<ChoiceChip label="País" options={countries} value={null} anyText="Todos los países" onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: 'País' }));
      await user.keyboard('po');
      expect(screen.getByRole('menuitemradio', { name: 'Polonia' })).toHaveFocus();
      await user.keyboard('r');
      expect(screen.getByRole('menuitemradio', { name: 'Portugal' })).toHaveFocus();
      await user.keyboard('zzz');
      expect(screen.getByRole('menuitemradio', { name: 'Portugal' })).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onChange).toHaveBeenCalledWith('PT');
    });

    it('un nombre largo se acorta a la vista pero el nombre accesible sigue completo', () => {
      const long = 'Territorio Británico del Océano Índico';
      render(<ChoiceChip label="País" options={[{ id: 'IO', name: long }]} value="IO" anyText="Todos" onChange={vi.fn()} />);
      const chip = screen.getByRole('button', { name: `País: ${long}` });
      expect(chip.querySelector('.truncate')).toHaveTextContent(`País: ${long}`);
      expect(chip).toHaveClass('max-w-full');
    });
  });

  it('el input chip se quita con su botón', async () => {
    const onRemove = vi.fn();
    const user = userEvent.setup();
    render(<InputChip label="PE-RUC 20100412447" removeLabel="Quitar PE-RUC 20100412447" onRemove={onRemove} />);
    await user.click(screen.getByRole('button', { name: 'Quitar PE-RUC 20100412447' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});

describe('FilterChip: texto con varias marcadas y máximo de la selección', () => {
  const options = [
    { value: 'a', label: 'Alfa' },
    { value: 'b', label: 'Beta' },
    { value: 'c', label: 'Gamma', disabled: true },
  ];

  it('resume con la función dada y no deja marcar una opción deshabilitada, pero sí desmarcar una marcada', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterChip label="Rol" options={options} selection={['a', 'b']} onChange={onChange} summary={(labels) => labels.join(' y ')} />);
    await user.click(screen.getByRole('button', { name: 'Rol: Alfa y Beta' }));
    expect(screen.getByRole('checkbox', { name: 'Gamma' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Alfa' }));
    expect(onChange).toHaveBeenCalledWith(['b']);
  });
});

describe('densidad de Google Drive (D-994 §2 y §3)', () => {
  it('la barra de búsqueda mide 48 dp por omisión (`h-search`) y 56 dp solo si se pide', () => {
    const { rerender } = render(<SearchBar label="Buscar" value="" onSearch={() => undefined} />);
    expect(screen.getByRole('searchbox', { name: 'Buscar' }).parentElement).toHaveClass('h-search');
    rerender(<SearchBar label="Buscar" value="" height={56} onSearch={() => undefined} />);
    expect(screen.getByRole('searchbox', { name: 'Buscar' }).parentElement).toHaveClass('h-14');
  });

  it('el estilo único del chip: 32 dp con objetivo de 48 dp; 8 dp junto a un icono y 16 dp sin él', () => {
    expect(filterChipStyles({ applied: false }).split(' ')).toEqual(expect.arrayContaining(['h-chip', 'target-48', 'pl-4', 'pr-2', 'border']));
    expect(filterChipStyles({ applied: true, trailingIcon: false }).split(' ')).toEqual(expect.arrayContaining(['pl-2', 'pr-4', 'bg-secondary-container']));
    render(<FilterChip label="Estado" options={[{ value: 'a', label: 'A' }]} selection={[]} onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: /Estado/ })).toHaveClass(...filterChipStyles({ applied: false }).split(' '));
  });

  it('el botón `xs` mide 32 dp como los chips, conserva el objetivo de 48 dp y no cambia de forma', () => {
    render(
      <>
        <Button size="xs" variant="tonal">
          Buscar
        </Button>
        <Button size="xs">Limpiar filtros</Button>
        <Button variant="tonal">Normal</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Buscar' })).toHaveClass('h-chip', 'target-48', 'rounded-button', 'px-4');
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toHaveClass('h-chip', 'px-3');
    expect(screen.getByRole('button', { name: 'Normal' })).toHaveClass('h-10', 'px-6');
    expect(screen.getByRole('button', { name: 'Normal' })).not.toHaveClass('h-chip');
  });
});
