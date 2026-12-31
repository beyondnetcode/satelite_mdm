import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { IconButton } from './Button.tsx';
import { DateField } from './DateField.tsx';
import { TimeField } from './TimeField.tsx';
import { MasterDataAutocomplete, MasterDataField, MasterDataSelect } from './MasterDataField.tsx';
import { YesNoField } from './YesNoField.tsx';
import { TextField } from './Fields.tsx';
import { ActionMenu, SelectionMenu } from './ActionMenu.tsx';
import { parseTypedDate, displayDate } from './dates.ts';

const CUSTOMERS = [
  { id: 'agroexport-sur', name: 'Agroexport Sur' },
  { id: 'industrias-norte', name: 'Industrias Norte' },
  { id: 'pesquera-andina', name: 'Pesquera Andina' },
];

describe('Tooltip de M3 (WCAG 1.4.13)', () => {
  it('aparece con el foco del teclado, no tapa el control y Escape lo cierra', async () => {
    const user = userEvent.setup();
    render(<IconButton aria-label="Actualizar">i</IconButton>);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    await user.tab();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Actualizar');
    expect(screen.getByRole('button', { name: 'Actualizar' })).not.toHaveAttribute('title');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});

describe('CampoMaestro (menú desplegable con filtrado)', () => {
  it('filtra al escribir, elige con el teclado y envía el id en el formulario', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <form aria-label="f">
        <MasterDataSelect label="Cliente" name="clienteId" options={CUSTOMERS} onValueChange={onChange} required />
      </form>,
    );
    const combo = screen.getByRole('combobox', { name: /Cliente/ });
    await user.type(combo, 'indus');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('industrias-norte');
    expect(combo).toHaveValue('Industrias Norte');
    const data = new FormData(screen.getByRole('form', { name: 'f' }));
    expect(data.get('clienteId')).toBe('industrias-norte');
  });

  it('solo selecciona: lo escrito que no es una opción se restaura al salir; un campo opcional ofrece «Sin selección»', async () => {
    const user = userEvent.setup();
    render(<MasterDataSelect label="Agencia" options={CUSTOMERS} defaultValue="agroexport-sur" />);
    const combo = screen.getByRole('combobox', { name: /Agencia/ });
    await user.click(combo);
    expect(screen.getByRole('option', { name: 'Sin selección' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.type(combo, 'zzz');
    await user.tab();
    expect(combo).toHaveValue('Agroexport Sur');
  });

  it('mientras llegan las opciones dice «Cargando opciones…» dentro del campo', () => {
    render(<MasterDataSelect label="Cliente" options={[]} loading />);
    expect(screen.getByRole('combobox')).toHaveAttribute('placeholder', 'Cargando opciones…');
  });

  const WITH_RUC = CUSTOMERS.map((customer, index) => ({ ...customer, attributes: { RUC: `2049876543${index}`, Estado: index === 1 ? 'Suspendido' : 'Activo' } }));
  /** 25 opciones con país: más de una página. */
  const MANY = Array.from({ length: 25 }, (_, index) => ({
    id: `puerto-${String(index).padStart(2, '0')}`,
    name: `Puerto ${String(index).padStart(2, '0')}`,
    attributes: { País: index % 2 === 0 ? 'Perú' : 'Chile' },
  }));

  it('el «···» solo aparece donde la búsqueda aporta: con `searchModal` y una lista larga o con atributos; no en una corta y sin atributos', () => {
    const { rerender } = render(<MasterDataSelect label="Cliente" options={CUSTOMERS} searchModal />);
    expect(screen.queryByRole('button', { name: 'Buscar Cliente en la lista' })).not.toBeInTheDocument();
    rerender(<MasterDataSelect label="Cliente" options={WITH_RUC} />);
    expect(screen.queryByRole('button', { name: 'Buscar Cliente en la lista' })).not.toBeInTheDocument();
    rerender(<MasterDataSelect label="Cliente" options={WITH_RUC} searchModal />);
    expect(screen.getByRole('button', { name: 'Buscar Cliente en la lista' })).toBeInTheDocument();
    rerender(<MasterDataSelect label="Cliente" options={MANY} searchModal />);
    expect(screen.getByRole('button', { name: 'Buscar Cliente en la lista' })).toBeInTheDocument();
  });

  it('la búsqueda es una tabla con una columna por atributo; filtra por cualquiera, marca lo que coincide y elegir cambia el campo', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MasterDataSelect label="Cliente" options={WITH_RUC} onValueChange={onChange} searchModal />);
    await user.click(screen.getByRole('button', { name: 'Buscar Cliente en la lista' }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar cliente' });
    expect(within(dialog).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Nombre', 'RUC', 'Estado']);
    expect(within(dialog).getAllByRole('row')).toHaveLength(4);
    const search = within(dialog).getByRole('combobox', { name: 'Buscar' });
    await user.type(search, 'SUSPEND');
    expect(within(dialog).getAllByRole('row')).toHaveLength(2);
    expect(within(dialog).getByText('Industrias Norte').closest('tr')).toBeInTheDocument();
    expect(dialog.querySelectorAll('mark')).toHaveLength(1);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith('industrias-norte');
    expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('Industrias Norte');
  });

  it('con más de una página: «1–10 de 25», las páginas se recorren con los botones y con Re Pág/Av Pág, y ordenar o buscar vuelve a la primera', async () => {
    const user = userEvent.setup();
    render(<MasterDataSelect label="Puerto" options={MANY} searchModal />);
    await user.click(screen.getByRole('button', { name: 'Buscar Puerto en la lista' }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar puerto' });
    const status = () => within(dialog).getByRole('status');
    expect(status()).toHaveTextContent('1–10 de 25');
    expect(within(dialog).getAllByRole('row')).toHaveLength(11);
    await user.click(within(dialog).getByRole('button', { name: 'Página siguiente' }));
    expect(status()).toHaveTextContent('11–20 de 25');
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar' }), '{PageDown}');
    expect(status()).toHaveTextContent('21–25 de 25');
    expect(within(dialog).getByRole('button', { name: 'Página siguiente' })).toHaveAttribute('aria-disabled', 'true');
    // Ordenar por país (descendente tras dos pulsaciones) devuelve a la primera página.
    const country = within(dialog).getByRole('button', { name: /^País/ });
    await user.click(country);
    expect(country.closest('th')).toHaveAttribute('aria-sort', 'ascending');
    expect(status()).toHaveTextContent('1–10 de 25');
    await user.click(country);
    expect(country.closest('th')).toHaveAttribute('aria-sort', 'descending');
    expect(within(dialog).getAllByRole('row')[1]).toHaveTextContent('Perú');
    // Escribir filtra y vuelve a la primera página.
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar' }), '1');
    expect(status()).toHaveTextContent('1–10 de 12');
  });

  it('la paginación está siempre a la vista, con números de página, filas por página y filtros por las columnas con pocos valores', async () => {
    const user = userEvent.setup();
    const HUNDRED = Array.from({ length: 100 }, (_, index) => ({
      id: `c-${String(index).padStart(3, '0')}`,
      name: `Cliente ${String(index).padStart(3, '0')}`,
      attributes: { Estado: index % 4 === 0 ? 'Suspendido' : 'Activo' },
    }));
    render(<MasterDataSelect label="Cliente" options={HUNDRED} searchModal />);
    await user.click(screen.getByRole('button', { name: 'Buscar Cliente en la lista' }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar cliente' });
    const status = () => within(dialog).getByRole('status');
    expect(status()).toHaveTextContent('1–10 de 100');
    // Números de página: salta con «…» y lleva directo a cualquiera.
    expect(within(dialog).getByRole('button', { name: 'Página 1' })).toHaveAttribute('aria-current', 'page');
    await user.click(within(dialog).getByRole('button', { name: 'Página 10' }));
    expect(status()).toHaveTextContent('91–100 de 100');
    await user.click(within(dialog).getByRole('button', { name: 'Página 1' }));
    expect(status()).toHaveTextContent('1–10 de 100');
    await user.click(within(dialog).getByRole('button', { name: 'Página 2' }));
    expect(status()).toHaveTextContent('11–20 de 100');
    // Filas por página.
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Filas por página' }), '50');
    expect(status()).toHaveTextContent('1–50 de 100');
    // Filtro por Estado: acota el total y se limpia.
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Estado' }), 'Suspendido');
    expect(status()).toHaveTextContent('1–25 de 25');
    await user.click(within(dialog).getByRole('button', { name: 'Limpiar filtros' }));
    expect(status()).toHaveTextContent('1–50 de 100');
  });

  it('con una sola página no hay paginación ni filas por página: solo «1–4 de 4»', async () => {
    const user = userEvent.setup();
    render(<MasterDataSelect label="Cliente" options={WITH_RUC} searchModal />);
    await user.click(screen.getByRole('button', { name: 'Buscar Cliente en la lista' }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar cliente' });
    expect(within(dialog).getByRole('status')).toHaveTextContent('1–3 de 3');
    expect(within(dialog).queryByRole('navigation', { name: 'Páginas de resultados' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: 'Filas por página' })).not.toBeInTheDocument();
  });

  it('el diálogo dice cuando nada coincide, y cancelar no cambia la selección', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MasterDataSelect label="Cliente" options={WITH_RUC} defaultValue="agroexport-sur" onValueChange={onChange} searchModal />);
    await user.click(screen.getByRole('button', { name: 'Buscar Cliente en la lista' }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar cliente' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar' }), 'zzz');
    expect(within(dialog).getAllByText('Ninguna opción coincide con «zzz».').length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: 'Seleccionar' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('combobox', { name: 'Cliente' })).toHaveValue('Agroexport Sur');
  });

  it('F-11: con `matchedIds`, lo que el servidor encontró por código no se vuelve a filtrar por nombre; sin él, se filtra como siempre', async () => {
    const user = userEvent.setup();
    // El servidor encontró «Palta Hass» por su subpartida «0804»: el nombre no contiene el texto.
    const FOUND = [{ id: 'QA-CEX-PR01', name: 'Palta Hass' }];
    const { rerender } = render(<MasterDataSelect label="Producto" options={FOUND} onTextChange={() => undefined} matchedIds={['QA-CEX-PR01']} required searchModal />);
    await user.type(screen.getByRole('combobox', { name: /Producto/ }), '0804');
    expect(screen.getByRole('option', { name: 'Palta Hass' })).toBeInTheDocument();
    // El «···» tampoco descarta lo encontrado.
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Buscar Producto en la lista' }));
    const dialog = await screen.findByRole('dialog', { name: 'Buscar producto' });
    await user.type(within(dialog).getByRole('combobox', { name: 'Buscar' }), '0804');
    expect(within(dialog).getByText('Palta Hass')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    // Por omisión (un select que no busca en el servidor), el filtro local por nombre se conserva.
    rerender(<MasterDataSelect label="Producto" options={FOUND} required />);
    const combo = screen.getByRole('combobox', { name: /Producto/ });
    await user.clear(combo);
    await user.type(combo, '0804');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getByText('No hay coincidencias.')).toBeInTheDocument();
  });

  it('el «···» se apaga con el campo deshabilitado', () => {
    render(<MasterDataSelect label="Servicio" options={WITH_RUC} disabled searchModal />);
    expect(screen.getByRole('button', { name: 'Buscar Servicio en la lista' })).toBeDisabled();
  });
});

describe('Variantes del campo de un maestro: selección, sugerencias y densidad de tabla', () => {
  it('MasterDataAutocomplete no abre la lista al hacer clic, sí al escribir, y borrar el texto quita el valor', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MasterDataAutocomplete label="Clase IMO" options={CUSTOMERS} defaultValue="agroexport-sur" onValueChange={onChange} />);
    const field = screen.getByRole('combobox', { name: 'Clase IMO' });
    await user.click(field);
    expect(field).toHaveAttribute('aria-expanded', 'false');
    await user.clear(field);
    expect(onChange).toHaveBeenLastCalledWith('');
    await user.type(field, 'nort');
    expect(screen.getByRole('listbox', { name: 'Clase IMO' })).toBeInTheDocument();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Industrias Norte']);
  });

  it('density="table": etiqueta y «(obligatorio)» para lectores con la tabla ancha, ayuda solo para lectores y el resto de la etiqueta en el nombre', () => {
    render(<MasterDataSelect label="Tipo" labelRest="de contenedor" labelSuffix="1" options={CUSTOMERS} required density="table" help="Elige uno" />);
    const field = screen.getByRole('combobox', { name: 'Tipo de contenedor 1 (obligatorio)' });
    const label = document.querySelector(`label[for="${field.id}"]`);
    expect(label?.className).toContain('@2xl:sr-only');
    expect(screen.getByText('(obligatorio)')).toHaveClass('@2xl:sr-only');
    expect(screen.getByText('de contenedor')).toHaveClass('@2xl:sr-only');
    expect(screen.getByText('Elige uno')).toHaveClass('sr-only');
  });

  it('density="table" con rowRequired: la etiqueta y su «(obligatorio)» se ven también con la tabla ancha', () => {
    render(<MasterDataSelect label="Tecnología" labelRest="del contenedor" options={CUSTOMERS} required rowRequired density="table" />);
    const field = screen.getByRole('combobox', { name: 'Tecnología del contenedor (obligatorio)' });
    expect(document.querySelector(`label[for="${field.id}"]`)?.className).not.toContain('sr-only');
  });

  it('en un formulario el resto de la etiqueta y la ayuda se ven', () => {
    render(<MasterDataSelect label="Tipo" labelRest="de contenedor" options={CUSTOMERS} help="Elige uno" />);
    expect(screen.getByText('de contenedor').className).toBe('');
    expect(screen.getByText('Elige uno')).not.toHaveClass('sr-only');
  });

  it('MasterDataField (compatibilidad de la 1.0.0) conserva sus clases y suggestOnType', async () => {
    const user = userEvent.setup();
    render(
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- se prueba a propósito la API de la 1.0.0 que siguen usando los remotes anteriores.
      <MasterDataField label="Servicio" labelSuffix="2" labelClassName="clase-etiqueta" requiredMarkClassName="clase-marca" required helpHidden help="Ayuda" suggestOnType options={CUSTOMERS} />,
    );
    const field = screen.getByRole('combobox', { name: 'Servicio 2 (obligatorio)' });
    expect(document.querySelector(`label[for="${field.id}"]`)?.className).toContain('clase-etiqueta');
    expect(screen.getByText('(obligatorio)')).toHaveClass('clase-marca');
    expect(screen.getByText('Ayuda')).toHaveClass('sr-only');
    await user.click(field);
    expect(field).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('TextField con densidad (G-1375)', () => {
  it('density="table": etiqueta y «(obligatorio)» para lectores con la tabla ancha y la ayuda solo para lectores, como MasterDataSelect', () => {
    render(<TextField label="Cantidad" labelSuffix="1" required density="table" help="Unidades" />);
    const field = screen.getByRole('textbox', { name: 'Cantidad 1 (obligatorio)' });
    expect(document.querySelector(`label[for="${field.id}"]`)?.className).toContain('@2xl:sr-only');
    expect(screen.getByText('(obligatorio)')).toHaveClass('@2xl:sr-only');
    expect(screen.getByText('1')).toHaveClass('sr-only');
    expect(screen.getByText('Unidades')).toHaveClass('sr-only');
  });

  it('en un formulario (por omisión) la etiqueta y la ayuda se ven; con rowRequired la etiqueta se ve también en la tabla', () => {
    const { unmount } = render(<TextField label="Nombre" help="Como en el documento" />);
    expect(document.querySelector('label')?.className).not.toContain('sr-only');
    expect(screen.getByText('Como en el documento')).not.toHaveClass('sr-only');
    unmount();
    render(<TextField label="Tecnología" required rowRequired density="table" />);
    expect(document.querySelector('label')?.className).not.toContain('sr-only');
  });

  it('las props de clases de la 1.0.0 (obsoletas) siguen funcionando y no llegan al <input>', () => {
    render(
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- se prueba a propósito la API de la 1.0.0 que siguen usando los remotes anteriores.
      <TextField label="Servicio" labelSuffix="2" labelClassName="clase-etiqueta" requiredMarkClassName="clase-marca" required helpHidden help="Ayuda" />,
    );
    const field = screen.getByRole('textbox', { name: 'Servicio 2 (obligatorio)' });
    expect(document.querySelector(`label[for="${field.id}"]`)?.className).toContain('clase-etiqueta');
    expect(screen.getByText('(obligatorio)')).toHaveClass('clase-marca');
    expect(screen.getByText('Ayuda')).toHaveClass('sr-only');
    expect(field).not.toHaveAttribute('labelclassname');
    expect(field).not.toHaveAttribute('helphidden');
  });
});

describe('CampoFecha y CampoHora', () => {
  it('interpretan dd/mm/aaaa y devuelven una fecha civil; un texto incompleto se conserva para que el validador lo rechace', () => {
    expect(parseTypedDate('18102026')).toBe('2026-10-18');
    expect(parseTypedDate('3102026')).toBe('31/02/026');
    expect(parseTypedDate('31022026')).toBe('31/02/2026');
    expect(displayDate('2026-10-18')).toBe('18/10/2026');
  });

  it('escribir da la fecha civil; el selector acoplado elige un día con el teclado', async () => {
    const user = userEvent.setup();
    function Box() {
      const [value, setValue] = useState('');
      return <DateField label="ETD" value={value} onValueChange={setValue} />;
    }
    render(<Box />);
    await user.type(screen.getByLabelText('ETD'), '25/10/2026');
    expect(screen.getByLabelText('ETD')).toHaveValue('25/10/2026');
    await user.click(screen.getByRole('button', { name: 'Elegir fecha de ETD' }));
    const day = await screen.findByRole('button', { name: /sábado, 24 de octubre de 2026/ });
    await user.click(day);
    expect(screen.getByLabelText('ETD')).toHaveValue('24/10/2026');
  });

  it('el selector acoplado lleva los tokens de M3: surface-container-high, forma large (16 dp) y elevación nivel 3 (G-366)', async () => {
    const user = userEvent.setup();
    render(<DateField label="ETD" value="" onValueChange={() => undefined} />);
    await user.click(screen.getByRole('button', { name: 'Elegir fecha de ETD' }));
    const panel = screen.getByRole('dialog', { name: /ETD/ });
    expect(panel).toHaveClass('bg-surface-container-high', 'rounded-lg', 'shadow-level-3');
    expect(panel).not.toHaveClass('rounded-xl');
    expect(panel).not.toHaveClass('shadow-level-2');
  });

  it('el selector acoplado mide lo que M3: 360 dp de ancho, celdas de 48 dp con círculo de 40 dp y seis semanas reservadas (G-719)', async () => {
    const user = userEvent.setup();
    render(<DateField label="ETD" value="2026-02-10" onValueChange={() => undefined} />);
    await user.click(screen.getByRole('button', { name: 'Elegir fecha de ETD' }));
    const panel = screen.getByRole('dialog', { name: /ETD/ });
    expect(panel).toHaveClass('w-90', 'menu-max-width', 'px-3');
    const day = within(panel).getByRole('button', { name: /10 de febrero/ });
    expect(day).toHaveClass('size-10', 'target-48', 'text-body-large');
    const cell = day.parentElement;
    expect(cell).toHaveClass('h-12');
    // Siete días de la semana y seis semanas, aunque febrero de 2026 solo ocupe cinco: el panel no salta al pasar de mes.
    expect(cell?.parentElement?.children).toHaveLength(7 + 6 * 7);
  });

  it('el selector acoplado se alinea al final del campo si por el inicio se saldría de la ventana (G-719)', async () => {
    const user = userEvent.setup();
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(840);
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(552, 0, 360, 412));
    render(<DateField label="ETD" value="" onValueChange={() => undefined} />);
    await user.click(screen.getByRole('button', { name: 'Elegir fecha de ETD' }));
    const panel = screen.getByRole('dialog', { name: /ETD/ });
    expect(panel).toHaveClass('right-0');
    expect(panel).not.toHaveClass('left-0');
    rect.mockRestore();
    width.mockRestore();
  });

  it('la hora se escribe en 24 h, sin esfera de reloj', async () => {
    const user = userEvent.setup();
    render(<TimeField label="Hora de llenado" />);
    await user.type(screen.getByLabelText('Hora de llenado'), '0930');
    expect(screen.getByLabelText('Hora de llenado')).toHaveValue('09:30');
    expect(screen.queryByRole('button', { name: /Elegir hora/ })).not.toBeInTheDocument();
  });
});

describe('MenuAcciones', () => {
  it('abre con el foco en el primer elemento, se mueve con flechas, cierra con Escape y devuelve el foco', async () => {
    const user = userEvent.setup();
    const copy = vi.fn();
    render(
      <ActionMenu
        label="Más acciones"
        items={[
          { id: 'a', label: 'Copiar ID', onSelect: copy },
          { id: 'b', label: 'Cancelar servicio', onSelect: () => undefined, disabled: true, reason: 'El servicio ya se canceló.' },
        ]}
      />,
    );
    const button = screen.getByRole('button', { name: 'Más acciones' });
    await user.click(button);
    expect(screen.getByRole('menuitem', { name: 'Copiar ID' })).toHaveFocus();
    expect(screen.getByRole('menuitem', { name: /Cancelar servicio/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: /Cancelar servicio/ })).toHaveAccessibleDescription('El servicio ya se canceló.');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('el menú de casillas no se cierra al elegir y MenuSeleccion marca la opción vigente', async () => {
    const user = userEvent.setup();
    const toggle = vi.fn();
    const { unmount } = render(<ActionMenu label="Más" menuLabel="Columnas" items={[{ id: 'a', label: 'Booking', type: 'checkbox', checked: true, onSelect: toggle }]} />);
    await user.click(screen.getByRole('button', { name: 'Más' }));
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Booking' }));
    expect(toggle).toHaveBeenCalled();
    expect(screen.getByRole('menu', { name: 'Columnas' })).toBeInTheDocument();
    unmount();
    const change = vi.fn();
    render(<SelectionMenu label="Filas por página" options={[25, 50]} value={25} onChange={change} />);
    await user.click(screen.getByRole('button', { name: 'Filas por página: 25' }));
    expect(screen.getByRole('menuitemradio', { name: '25' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('menuitemradio', { name: '50' }));
    expect(change).toHaveBeenCalledWith(50);
  });
});

describe('Pregunta Sí o No', () => {
  it('sin las propiedades nuevas sigue siendo un grupo nativo sin respuesta por defecto', () => {
    render(<YesNoField label="¿Pregunta?" name="pregunta" />);
    const group = screen.getByRole('group', { name: '¿Pregunta?' });
    expect(group).not.toHaveAttribute('aria-expanded');
    expect(screen.getAllByRole('radio').map((radio) => (radio as HTMLInputElement).checked)).toEqual([false, false]);
  });

  it('como radiogroup expone aria-expanded y aria-controls, y avisa de la respuesta elegida sin dejar de ser no controlado', async () => {
    const onValueChange = vi.fn();
    // aria-query (ARIA 1.2) no lista aria-expanded en radiogroup; axe-core sí lo admite (G-632).
    // eslint-disable-next-line jsx-a11y/role-supports-aria-props
    render(<YesNoField label="¿Transporte?" name="transporte" defaultValue="SI" role="radiogroup" aria-expanded aria-controls="bloque" onValueChange={onValueChange} />);
    const group = screen.getByRole('radiogroup', { name: '¿Transporte?' });
    expect(group).toHaveAttribute('aria-expanded', 'true');
    expect(group).toHaveAttribute('aria-controls', 'bloque');
    expect(screen.getByRole('radio', { name: 'Sí' })).toBeChecked();
    await userEvent.setup().click(screen.getByRole('radio', { name: 'No' }));
    expect(onValueChange).toHaveBeenCalledWith('NO');
    expect(screen.getByRole('radio', { name: 'No' })).toBeChecked();
  });
});
