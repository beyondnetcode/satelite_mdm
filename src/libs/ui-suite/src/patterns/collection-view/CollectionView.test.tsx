import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CollectionView, type CollectionColumn } from './CollectionView.tsx';
import { contiguousGroups } from './row-groups.tsx';
import { parseViewPreference, useCollectionViewPreference, viewPreferenceKey, type ViewPreferenceStore } from './view-preference.ts';

interface Port {
  readonly code: string;
  readonly name: string;
  readonly country: string;
}

const ROWS: readonly Port[] = [
  { code: 'PECLL', name: 'Callao', country: 'Perú' },
  { code: 'PEPAI', name: 'Paita', country: 'Perú' },
];

const COLUMNS: ReadonlyArray<CollectionColumn<Port>> = [
  { id: 'code', label: 'Código', render: (row) => row.code },
  { id: 'name', label: 'Nombre', primary: true, render: (row) => row.name },
  { id: 'country', label: 'País', render: (row) => row.country },
];

const KEY = viewPreferenceKey('mdm.puertos', 'usuario-1');

function Ports({ store }: { readonly store?: ViewPreferenceStore | null }) {
  const preference = useCollectionViewPreference({ storageKey: KEY, columns: COLUMNS, ...(store === undefined ? {} : { store }) });
  return (
    <CollectionView
      label="Puertos"
      rows={ROWS}
      rowKey={(row) => row.code}
      columns={COLUMNS}
      preference={preference}
      rowActions={{ label: 'Acciones', render: (row) => <button type="button">{`Acciones de ${row.code}`}</button> }}
    />
  );
}

const headers = (): string[] => screen.getAllByRole('columnheader').map((cell) => cell.textContent);

async function openColumns(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Mostrar u ocultar columnas' }));
  return screen.getByRole('menu', { name: 'Columnas' });
}

describe('CollectionView: vista elegible y columnas de una lista', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('abre en tabla y cambia a galería y a compacta con los botones segmentados (aria-pressed)', async () => {
    const user = userEvent.setup();
    render(<Ports />);
    expect(screen.getByRole('table', { name: 'Puertos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tabla' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Galería' }));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const [first, ...others] = within(screen.getByRole('list', { name: 'Puertos' })).getAllByRole('listitem');
    if (first === undefined) throw new Error('la galería no pintó tarjetas');
    expect(others).toHaveLength(1);
    const card = within(first);
    // La tarjeta lleva el titular, las columnas principales (no las demás) y las acciones de la fila.
    expect(card.getByText('PECLL')).toBeInTheDocument();
    expect(card.getByText('Callao')).toBeInTheDocument();
    expect(card.queryByText('País:')).not.toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Acciones de PECLL' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Galería' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Compacta' }));
    expect(screen.getByRole('table', { name: 'Puertos' }).closest('[data-density]')).toHaveAttribute('data-density', 'compact');
  });

  it('oculta y vuelve a mostrar una columna; «Restablecer columnas» vuelve a las de omisión', async () => {
    const user = userEvent.setup();
    render(<Ports />);
    let menu = await openColumns(user);
    await user.click(within(menu).getByRole('menuitemcheckbox', { name: 'País' }));
    expect(headers()).toEqual(['Código', 'Nombre', 'Acciones']);

    menu = screen.getByRole('menu', { name: 'Columnas' });
    await user.click(within(menu).getByRole('menuitemcheckbox', { name: 'País' }));
    expect(headers()).toEqual(['Código', 'Nombre', 'País', 'Acciones']);

    await user.click(within(menu).getByRole('menuitemcheckbox', { name: 'Nombre' }));
    expect(headers()).toEqual(['Código', 'País', 'Acciones']);
    await user.click(within(screen.getByRole('menu', { name: 'Columnas' })).getByRole('menuitem', { name: /Restablecer columnas/ }));
    expect(headers()).toEqual(['Código', 'Nombre', 'País', 'Acciones']);
  });

  it('la columna obligatoria (identificador) no se puede ocultar, ni desde el menú ni desde el almacén', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(KEY, JSON.stringify({ view: 'table', hidden: ['code', 'country'] }));
    render(<Ports />);
    expect(headers()).toEqual(['Código', 'Nombre', 'Acciones']);
    const menu = await openColumns(user);
    const code = within(menu).getByRole('menuitemcheckbox', { name: /Código/ });
    expect(code).toHaveAttribute('aria-checked', 'true');
    expect(code).toHaveAttribute('aria-disabled', 'true');
    await user.click(code);
    expect(headers()).toContain('Código');
  });

  it('la preferencia persiste por usuario y por lista', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Ports />);
    await user.click(screen.getByRole('button', { name: 'Galería' }));
    unmount();
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? 'null')).toEqual({ view: 'gallery', hidden: [] });

    render(<Ports />);
    expect(screen.getByRole('button', { name: 'Galería' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(viewPreferenceKey('mdm.puertos', 'otro')).not.toBe(KEY);
  });

  it('si el almacenamiento falla, se usa la vista por defecto y la lista sigue funcionando', async () => {
    const user = userEvent.setup();
    const broken: ViewPreferenceStore = {
      getItem: () => {
        throw new DOMException('negado', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('lleno', 'QuotaExceededError');
      },
      removeItem: () => {
        throw new DOMException('negado', 'SecurityError');
      },
    };
    render(<Ports store={broken} />);
    expect(screen.getByRole('button', { name: 'Tabla' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Galería' }));
    expect(screen.getByRole('button', { name: 'Galería' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('un valor guardado ilegible o desconocido vale la vista por defecto', () => {
    const fallback = { view: 'table', hidden: [] } as const;
    expect(parseViewPreference('{no es json', COLUMNS, fallback)).toEqual(fallback);
    expect(parseViewPreference(JSON.stringify({ view: 'mosaico', hidden: ['inventada', 3] }), COLUMNS, fallback)).toEqual(fallback);
  });

  it('el identificador puede no ser la primera columna: no se oculta, encabeza la fila y titula la tarjeta', async () => {
    const user = userEvent.setup();
    const columns: ReadonlyArray<CollectionColumn<Port>> = [
      { id: 'country', label: 'País', render: (row) => row.country },
      { id: 'code', label: 'Código', required: true, render: (row) => row.code },
      { id: 'name', label: 'Nombre', primary: true, render: (row) => row.name },
    ];
    function Reordered() {
      const preference = useCollectionViewPreference({ storageKey: 'suite.vista.prueba.orden', columns, store: null });
      return (
        <CollectionView
          label="Puertos"
          rows={ROWS}
          rowKey={(row) => row.code}
          columns={columns}
          preference={preference}
          rowHeader="name"
          rowSelection={{ label: 'Seleccionar', render: (row) => <input type="checkbox" aria-label={`Seleccionar ${row.code}`} /> }}
          rowDetail={{ id: (row) => `detalle-${row.code}`, render: (row) => (row.code === 'PECLL' ? <p>Detalle de Callao</p> : null) }}
        />
      );
    }
    render(<Reordered />);
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['Callao', 'Paita']);
    expect(screen.getByRole('checkbox', { name: 'Seleccionar PECLL' })).toBeInTheDocument();
    expect(screen.getByText('Detalle de Callao').closest('tr')).toHaveAttribute('id', 'detalle-PECLL');
    const menu = await openColumns(user);
    expect(within(menu).getByRole('menuitemcheckbox', { name: /Código/ })).toHaveAttribute('aria-disabled', 'true');
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'País' })).not.toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Galería' }));
    const [first] = within(screen.getByRole('list', { name: 'Puertos' })).getAllByRole('listitem');
    if (first === undefined) throw new Error('la galería no pintó tarjetas');
    const card = within(first);
    expect(card.getByText('PECLL')).toBeInTheDocument();
    expect(card.getByRole('checkbox', { name: 'Seleccionar PECLL' })).toBeInTheDocument();
    expect(card.getByText('Detalle de Callao').closest('[id]')).toHaveAttribute('id', 'detalle-PECLL');
  });

  it('el clic en la fila (fuera de sus enlaces y botones) la entrega con su enlace; la elegida lleva aria-current; el identificador puede ir fijo', async () => {
    const user = userEvent.setup();
    const clicked: Array<{ readonly code: string; readonly link: string | null }> = [];
    const columns: ReadonlyArray<CollectionColumn<Port>> = [
      { id: 'code', label: 'Código', render: (row) => <a href={`/puertos/${row.code}`}>{row.code}</a> },
      { id: 'name', label: 'Nombre', primary: true, render: (row) => row.name },
    ];
    function Selectable() {
      const preference = useCollectionViewPreference({ storageKey: KEY, columns, store: null });
      return (
        <CollectionView
          label="Puertos"
          rows={ROWS}
          rowKey={(row) => row.code}
          columns={columns}
          preference={preference}
          stickyKeyColumn
          selectedRowKey="PEPAI"
          onRowClick={(row, link) => clicked.push({ code: row.code, link: link?.getAttribute('href') ?? null })}
          rowActions={{ label: 'Acciones', render: (row) => <button type="button">{`Acciones de ${row.code}`}</button> }}
        />
      );
    }
    render(<Selectable />);
    await user.click(screen.getByText('Callao'));
    expect(clicked).toEqual([{ code: 'PECLL', link: '/puertos/PECLL' }]);
    // Un botón de la fila atiende su propio clic: el de la fila no se repite.
    await user.click(screen.getByRole('button', { name: 'Acciones de PECLL' }));
    expect(clicked).toHaveLength(1);
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[1]).not.toHaveAttribute('aria-current');
    expect(rows[2]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('columnheader', { name: 'Código' }).className).toContain('sticky');
    expect(screen.getByRole('link', { name: 'PECLL' }).closest('td')?.className).toContain('sticky');

    await user.click(screen.getByRole('button', { name: 'Galería' }));
    const cards = within(screen.getByRole('list', { name: 'Puertos' })).getAllByRole('listitem');
    expect(cards[1]).toHaveAttribute('aria-current', 'true');
    await user.click(within(cards[1] ?? document.body).getByText('Paita'));
    expect(clicked.at(-1)).toEqual({ code: 'PEPAI', link: '/puertos/PEPAI' });
  });
});

describe('CollectionView: grupos de filas seguidas', () => {
  beforeEach(() => window.localStorage.clear());

  const PORTS: readonly Port[] = [...ROWS, { code: 'CLVAP', name: 'Valparaíso', country: 'Chile' }];

  function Grouped() {
    const preference = useCollectionViewPreference({ storageKey: KEY, columns: COLUMNS });
    const label = (rows: readonly Port[]) => `${rows[0]?.country ?? ''}, ${String(rows.length)} puertos`;
    return <CollectionView label="Puertos" rows={PORTS} rowKey={(row) => row.code} columns={COLUMNS} preference={preference} rowGroups={{ key: (row) => row.country, label, header: label }} />;
  }

  it('junta solo las filas seguidas con la misma clave, en el orden en que llegan', () => {
    expect(contiguousGroups(['a', 'a', 'b', 'a'], (value) => value).map((group) => [group.key, group.rows.length])).toEqual([
      ['a', 2],
      ['b', 1],
      ['a', 1],
    ]);
  });

  it('en la tabla, cada grupo es un tbody con su cabecera, que pliega y despliega sus filas', async () => {
    const user = userEvent.setup();
    render(<Grouped />);
    const table = screen.getByRole('table', { name: 'Puertos' });
    const peru = within(table).getByRole('button', { name: 'Perú, 2 puertos' });
    expect(peru).toHaveAttribute('aria-expanded', 'true');
    expect(peru.closest('th')).toHaveAttribute('scope', 'rowgroup');
    // La cabecera de la tabla y un tbody por grupo.
    expect(within(table).getAllByRole('rowgroup')).toHaveLength(3);
    await user.click(peru);
    expect(peru).toHaveAttribute('aria-expanded', 'false');
    expect(within(table).queryByRole('cell', { name: 'Paita' })).not.toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: 'Valparaíso' })).toBeInTheDocument();
    await user.click(peru);
    expect(within(table).getByRole('cell', { name: 'Paita' })).toBeInTheDocument();
  });

  it('en la galería, cada grupo es una sección con su cabecera plegable y sus tarjetas', async () => {
    const user = userEvent.setup();
    render(<Grouped />);
    await user.click(screen.getByRole('button', { name: 'Galería' }));
    const chile = screen.getByRole('region', { name: 'Chile, 1 puertos' });
    expect(within(chile).getAllByRole('listitem')).toHaveLength(1);
    await user.click(within(chile).getByRole('button', { name: 'Chile, 1 puertos' }));
    expect(within(chile).queryByRole('list')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Perú, 2 puertos' })).getAllByRole('listitem')).toHaveLength(2);
  });
});
