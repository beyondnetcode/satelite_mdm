import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { TextField } from '../Fields.tsx';
import { CardList } from './CardList.tsx';
import { DataTable, DateTimeCell, EmptyCell } from './DataTable.tsx';
import { ListItem } from './ListItem.tsx';
import { SkeletonRows } from './SkeletonRows.tsx';
import { DefinitionSection } from './DefinitionSection.tsx';
import { EmptyState } from '../EmptyState.tsx';
import { ErrorNavigationContext, ErrorSummary, REVEAL_FIELD_EVENT } from './ErrorSummary.tsx';
import { LoadMore } from './LoadMore.tsx';
import { ReadOnlyField } from './ReadOnlyField.tsx';
import { SectionCard } from './SectionCard.tsx';
import { TableRegion } from './TableRegion.tsx';
import { TABLE_STYLES } from '../table-styles.ts';

interface Row {
  readonly id: string;
  readonly name: string;
}

const ROWS: readonly Row[] = [
  { id: 'SIL-00001', name: 'Uno' },
  { id: 'SIL-00002', name: '' },
];

describe('ErrorSummary', () => {
  it('es una alerta con un enlace por campo que lleva el foco al control', async () => {
    const user = userEvent.setup();
    render(
      <>
        <ErrorSummary title="Revisa 1 campo" errors={[{ fieldId: 'campo-cliente', label: 'Cliente', message: 'Elige el cliente.' }]} />
        <TextField fieldId="campo-cliente" label="Cliente" />
      </>,
    );
    const alert = screen.getByRole('alert');
    await user.click(within(alert).getByRole('link', { name: 'Cliente: Elige el cliente.' }));
    expect(screen.getByLabelText('Cliente')).toHaveFocus();
  });

  it('con «attempt» recibe el foco en cada intento en vez de anunciarse, y sin errores no se pinta', () => {
    const errors = [{ fieldId: 'campo-codigo', message: 'Escribe el código.' }];
    const { rerender } = render(<ErrorSummary errors={[]} attempt={0} />);
    expect(screen.queryByText('Revisa los campos marcados.')).not.toBeInTheDocument();
    rerender(<ErrorSummary errors={errors} attempt={1} />);
    const summary = screen.getByText('Revisa los campos marcados.').closest('[tabindex="-1"]');
    expect(summary).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Escribe el código.' })).toBeInTheDocument();
    if (summary instanceof HTMLElement) summary.blur();
    rerender(<ErrorSummary errors={errors} attempt={2} />);
    expect(summary).toHaveFocus();
  });

  it('con «announce» en falso no es alerta ni toma el foco: lo decide el contenedor de quien lo monta', () => {
    render(<ErrorSummary title="No se inició sesión. Corrige 1 campo:" announce={false} errors={[{ fieldId: 'acceso-usuario', message: 'Indica tu usuario.' }]} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('No se inició sesión. Corrige 1 campo:').closest('[tabindex="-1"]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Indica tu usuario.' })).toHaveAttribute('href', '#acceso-usuario');
  });

  it('G-1461: el aviso al control nombra el campo de dentro (`innerField`) solo si el error lo trae; sin él, `detail` es null', async () => {
    const user = userEvent.setup();
    const details: unknown[] = [];
    render(
      <>
        <ErrorSummary
          errors={[
            { fieldId: 'abre-modal', label: 'Hora', message: 'Indica la hora.', innerField: 'fillingTime' },
            { fieldId: 'abre-modal', label: 'Lugar', message: 'Escribe el lugar.' },
          ]}
        />
        <button type="button" id="abre-modal">
          Datos adicionales
        </button>
      </>,
    );
    screen.getByRole('button', { name: 'Datos adicionales' }).addEventListener(REVEAL_FIELD_EVENT, (event) => {
      details.push(event instanceof CustomEvent ? event.detail : 'sin CustomEvent');
    });
    const alert = screen.getByRole('alert');
    await user.click(within(alert).getByRole('link', { name: 'Hora: Indica la hora.' }));
    await user.click(within(alert).getByRole('link', { name: 'Lugar: Escribe el lugar.' }));
    expect(details).toEqual([{ innerField: 'fillingTime' }, null]);
    expect(screen.getByRole('button', { name: 'Datos adicionales' })).toHaveFocus();
  });

  it('dentro de un diálogo de errores, un error sin etiqueta es solo el mensaje', () => {
    render(
      <ErrorNavigationContext.Provider value={() => undefined}>
        <ErrorSummary errors={[{ fieldId: 'campo-codigo', message: 'Escribe el código.' }]} />
      </ErrorNavigationContext.Provider>,
    );
    expect(screen.getByRole('link', { name: 'Escribe el código.' })).toBeInTheDocument();
  });
});

describe('ReadOnlyField', () => {
  it('se ve pero no se edita, y dice por qué', () => {
    render(<ReadOnlyField label="Aforo" value="" reason="Lo completará el TMS." />);
    expect(screen.getByLabelText('Aforo')).toHaveAttribute('readonly');
    expect(screen.getByText('Lo completará el TMS.')).toBeInTheDocument();
  });
});

describe('DataTable', () => {
  it('tiene caption, región desplazable con foco, enlace en la columna fija y «Sin dato» para el lector', async () => {
    const onSort = vi.fn();
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DataTable<Row, 'id' | 'name'>
          caption="Expedientes"
          regionLabel="Tabla de expedientes"
          keyColumn={{ id: 'id', label: 'ID', text: (row) => row.id }}
          columns={[{ id: 'name', label: 'Nombre', render: (row) => (row.name === '' ? <EmptyCell /> : row.name) }]}
          rows={ROWS}
          rowKey={(row) => row.id}
          rowHref={(row) => `/service-requests/${row.id}`}
          sort={null}
          defaultSort={{ column: 'id', direction: 'desc' }}
          onSort={onSort}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('table', { name: 'Expedientes' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tabla de expedientes' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('link', { name: 'SIL-00001' })).toHaveAttribute('href', '/service-requests/SIL-00001');
    expect(screen.getByText('Sin dato')).toHaveClass('sr-only');
    expect(screen.getByRole('columnheader', { name: /ID/ })).toHaveAttribute('aria-sort', 'descending');
    await user.click(screen.getByRole('button', { name: 'Nombre: ordenar' }));
    expect(onSort).toHaveBeenCalledWith('name');
  });

  it('sin `rowHref` es una tabla de lectura: la primera columna es texto y la fila no es clicable', () => {
    render(
      <MemoryRouter>
        <DataTable<Row, 'id' | 'name'>
          caption="Datos"
          regionLabel="Tabla de datos"
          keyColumn={{ id: 'id', label: 'ID', text: (row) => row.id }}
          columns={[{ id: 'name', label: 'Nombre', render: (row) => row.name }]}
          rows={ROWS}
          rowKey={(row) => row.id}
          sort={null}
          defaultSort={{ column: 'id', direction: 'desc' }}
          onSort={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'SIL-00001' })).toBeInTheDocument();
    expect(screen.getAllByRole('row')[1]).not.toHaveClass('cursor-pointer');
  });
});

describe('DataTable: filas que se despliegan (D-079)', () => {
  function Expandable() {
    const [open, setOpen] = useState<readonly string[]>([]);
    return (
      <MemoryRouter>
        <Routes>
          <Route
            path="/"
            element={
              <DataTable<Row, 'id' | 'name'>
                caption="Expedientes"
                regionLabel="Tabla de expedientes"
                keyColumn={{ id: 'id', label: 'ID', text: (row) => row.id }}
                columns={[{ id: 'name', label: 'Nombre', render: (row) => row.name }]}
                rows={ROWS}
                rowKey={(row) => row.id}
                rowHref={(row) => `/service-requests/${row.id}`}
                sort={null}
                defaultSort={{ column: 'id', direction: 'desc' }}
                onSort={() => undefined}
                expansion={{
                  isExpanded: (row) => open.includes(row.id),
                  onToggle: (row) => setOpen((ids) => (ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids, row.id])),
                  toggleLabel: (row) => `Solicitudes del expediente ${row.id}`,
                  render: (row) => <p>Detalle de {row.id}</p>,
                }}
              />
            }
          />
          <Route path="/service-requests/:id" element={<p>Detalle del expediente</p>} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('plegada no pinta filas de más; el clic en la fila la despliega y otro clic la pliega', async () => {
    const user = userEvent.setup();
    render(<Expandable />);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    await user.click(screen.getByRole('cell', { name: 'Uno' }));
    expect(screen.getByText('Detalle de SIL-00001')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(4);
    await user.click(screen.getByRole('cell', { name: 'Uno' }));
    expect(screen.queryByText('Detalle de SIL-00001')).not.toBeInTheDocument();
  });

  it('el clic sobre el icono del botón (un <svg>) despliega una sola vez: la fila no lo vuelve a plegar', async () => {
    const user = userEvent.setup();
    render(<Expandable />);
    const toggle = screen.getByRole('button', { name: 'Solicitudes del expediente SIL-00001' });
    const icon = toggle.querySelector('svg');
    if (icon === null) throw new Error('el botón no tiene icono');
    await user.click(icon);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Detalle de SIL-00001')).toBeInTheDocument();
  });

  it('el botón dice si está desplegada y qué fila de detalle controla; funciona con el teclado', async () => {
    const user = userEvent.setup();
    render(<Expandable />);
    const toggle = screen.getByRole('button', { name: 'Solicitudes del expediente SIL-00002' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).not.toHaveAttribute('aria-controls');
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-controls', screen.getByText('Detalle de SIL-00002').closest('tr')?.id);
    await user.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('el enlace del ID sigue abriendo el destino, sin desplegar', async () => {
    const user = userEvent.setup();
    render(<Expandable />);
    await user.click(screen.getByRole('link', { name: 'SIL-00001' }));
    expect(screen.getByText('Detalle del expediente')).toBeInTheDocument();
  });
});

describe('CardList', () => {
  it('es una lista con nombre y una tarjeta enlazada por fila', () => {
    render(
      <MemoryRouter>
        <CardList<Row> label="Expedientes" rows={ROWS} rowKey={(row) => row.id} rowHref={(row) => `/service-requests/${row.id}`} title={(row) => row.id} body={(row) => row.name} />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: 'Expedientes' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('link', { name: /SIL-00001/ })).toHaveAttribute('href', '/service-requests/SIL-00001');
  });
});

describe('LoadMore', () => {
  it('dice cuántos se muestran y carga más; en el tope explica qué hacer', async () => {
    const onLoadMore = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<LoadMore shown={25} total={40} hasMore loading={false} atLimit={false} limitText="Usa la búsqueda." onLoadMore={onLoadMore} />);
    expect(screen.getByText('Mostrando 25 de 40')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    expect(onLoadMore).toHaveBeenCalledOnce();
    rerender(<LoadMore shown={100} total={140} hasMore={false} loading={false} atLimit limitText="Usa la búsqueda." onLoadMore={onLoadMore} />);
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
    expect(screen.getByText('Usa la búsqueda.')).toBeInTheDocument();
  });
});

// El patrón usa el `EmptyState` único de `@suite/ui` (UI-11): el disco con icono, el título y la acción.
describe('EmptyState', () => {
  it('anuncia el vacío solo cuando responde a una acción', () => {
    const { rerender } = render(<EmptyState icon="search" title="No hay resultados." announce />);
    expect(screen.getByRole('status')).toHaveTextContent('No hay resultados.');
    rerender(<EmptyState icon="list_alt" title="Aún no hay expedientes." />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('SectionCard y DefinitionSection', () => {
  it('la tarjeta es una región con nombre y la sección plegable lista pares etiqueta/valor', () => {
    render(
      <SectionCard title="Datos del expediente">
        <DefinitionSection title="Operación" open items={[{ label: 'Sede', value: 'Callao' }]} />
      </SectionCard>,
    );
    const region = screen.getByRole('region', { name: 'Datos del expediente' });
    expect(within(region).getByRole('heading', { level: 2, name: 'Datos del expediente' })).toBeInTheDocument();
    expect(within(region).getByRole('group')).toHaveAttribute('open');
    expect(within(region).getByRole('term')).toHaveTextContent('Sede');
    expect(within(region).getByRole('definition')).toHaveTextContent('Callao');
  });
});

describe('TableRegion', () => {
  it('es el contenedor plano de la tabla y, si cabe, no añade región ni parada de foco', () => {
    render(
      <TableRegion label="Puertos">
        <table className={TABLE_STYLES.table}>
          <caption>Puertos</caption>
          <tbody>
            <tr>
              <td>PECLL</td>
            </tr>
          </tbody>
        </table>
      </TableRegion>,
    );
    const wrapper = screen.getByRole('table', { name: 'Puertos' }).parentElement;
    expect(wrapper).toHaveClass(TABLE_STYLES.wrapper);
    expect(wrapper).not.toHaveAttribute('tabindex');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});

describe('densidad de Google Drive (D-994) en los patrones', () => {
  const table = (extra: Partial<Parameters<typeof DataTable<Row, 'id' | 'name'>>[0]> = {}) => (
    <MemoryRouter>
      <DataTable<Row, 'id' | 'name'>
        caption="Expedientes"
        regionLabel="Tabla de expedientes"
        keyColumn={{ id: 'id', label: 'ID', text: (row) => row.id }}
        columns={[
          { id: 'name', label: 'Nombre', render: (row) => (row.name === '' ? <EmptyCell /> : row.name) },
        ]}
        rows={ROWS}
        rowKey={(row) => row.id}
        rowHref={(row) => `/service-requests/${row.id}`}
        sort={null}
        defaultSort={{ column: 'id', direction: 'desc' }}
        onSort={() => undefined}
        {...extra}
      />
    </MemoryRouter>
  );

  it('DataTable: celdas de una línea (48 dp, 40 dp en compacta) y fecha y hora juntas sin partir', () => {
    render(
      <>
        {table()}
        <DateTimeCell instant="2026-10-24T14:00:00-05:00" />
      </>,
    );
    for (const cell of screen.getAllByRole('cell')) expect(cell).toHaveClass('h-row-one-line');
    expect(screen.getByText('24 oct. 2026, 2:00 p. m.')).toHaveClass('whitespace-nowrap', 'tabular-nums');
  });

  it('DataTable con selección: el clic en la fila la selecciona sin navegar y entrega su enlace; el enlace sigue navegando', async () => {
    const user = userEvent.setup();
    const onSelectRow = vi.fn();
    const { rerender } = render(table({ onSelectRow, selectedKey: null }));
    await user.click(screen.getByText('Uno'));
    expect(onSelectRow).toHaveBeenCalledWith(ROWS[0], screen.getByRole('link', { name: 'SIL-00001' }));
    rerender(table({ onSelectRow, selectedKey: 'SIL-00001' }));
    const [, first, second] = screen.getAllByRole('row');
    // `aria-selected` no vale en la fila de una `table` (ARIA 1.2: solo en `grid`/`treegrid`): la elegida es `aria-current`.
    expect(screen.getByRole('table')).not.toHaveAttribute('role', 'grid');
    expect(first).toHaveAttribute('aria-current', 'true');
    expect(second).not.toHaveAttribute('aria-current');
    for (const row of screen.getAllByRole('row')) expect(row).not.toHaveAttribute('aria-selected');
    expect(screen.getByRole('link', { name: 'SIL-00001' })).toHaveAttribute('href', '/service-requests/SIL-00001');
  });

  it('SkeletonRows: filas del alto real, sin hueco y con divisor (sin salto al cargar)', () => {
    const { container } = render(<SkeletonRows count={3} />);
    const rows = container.firstElementChild?.children ?? [];
    expect(rows).toHaveLength(3);
    expect(container.firstElementChild).not.toHaveClass('gap-1');
    for (const row of rows) expect(row).toHaveClass('h-row-one-line', 'border-b', 'border-outline-variant');
  });

  it('CardList: sin caja, con divisores; con `threeLine`, elementos de 88 dp', () => {
    render(
      <MemoryRouter>
        <CardList<Row> label="Expedientes" threeLine rows={ROWS} rowKey={(row) => row.id} rowHref={(row) => `/service-requests/${row.id}`} title={(row) => row.id} body={(row) => row.name} />
      </MemoryRouter>,
    );
    const list = screen.getByRole('list', { name: 'Expedientes' });
    expect(list).not.toHaveClass('border', 'rounded-md');
    for (const item of within(list).getAllByRole('listitem')) expect(item).toHaveClass('border-b', 'min-h-22');
  });

  it('SectionCard `flat`: sección con nombre, sin caja y con divisor encima; la de por omisión es rellena con eyebrow (D-055)', () => {
    render(
      <>
        <SectionCard title="Documentos" variant="flat">
          <p>Contenido</p>
        </SectionCard>
        <SectionCard title="Pendientes" eyebrow="Hoy">
          <p>Contenido</p>
        </SectionCard>
      </>,
    );
    const flat = screen.getByRole('region', { name: 'Documentos' });
    expect(flat).toHaveClass('border-t', 'border-outline-variant');
    expect(flat).not.toHaveClass('rounded-xl', 'bg-surface-container-low');
    const filled = screen.getByRole('region', { name: 'Pendientes' });
    expect(filled).toHaveClass('rounded-xl', 'bg-surface-container-low');
    expect(filled).not.toHaveClass('border');
    expect(screen.getByText('Hoy')).toHaveClass('eyebrow');
  });

  it('ListItem: icono decorativo, titular, apoyo y zona final con sus botones', () => {
    render(
      <ul>
        <ListItem leading={<span>icono</span>} headline="booking.pdf" supporting="Booking · v1" trailing={<button type="button">Ver booking.pdf</button>} />
      </ul>,
    );
    const item = screen.getByRole('listitem');
    expect(within(item).getByText('icono').parentElement).toHaveAttribute('aria-hidden', 'true');
    expect(within(item).getByText('booking.pdf')).toHaveClass('truncate', 'text-body-large');
    expect(within(item).getByText('Booking · v1')).toHaveClass('text-body-small');
    expect(within(item).getByRole('button', { name: 'Ver booking.pdf' })).toBeInTheDocument();
    expect(item).toHaveClass('min-h-12');
  });
});
