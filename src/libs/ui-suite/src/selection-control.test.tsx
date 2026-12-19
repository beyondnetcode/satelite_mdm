import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox.tsx';
import { FilterChip } from './FilterChip.tsx';
import { RadioGroup } from './RadioGroup.tsx';
import { YesNoField } from './YesNoField.tsx';
import { CheckboxControl, RadioControl } from './selection-control.tsx';

/** El envoltorio del control (`data-selection-control`) que contiene un `input`. */
function controlOf(input: HTMLElement): HTMLElement {
  const wrapper = input.closest<HTMLElement>('[data-selection-control]');
  if (wrapper === null) throw new Error('el input no está dentro de un control de selección de M3');
  return wrapper;
}

function containerOf(input: HTMLElement): HTMLElement {
  const container = controlOf(input).querySelector<HTMLElement>('[data-selection-container]');
  if (container === null) throw new Error('el control no tiene contenedor');
  return container;
}

describe('Controles de selección de M3 (G-365)', () => {
  it('la casilla es un input nativo sin apariencia del navegador, con contenedor de 18 dp de forma xs y capa de estado de 40 dp', () => {
    render(<CheckboxControl aria-label="Acepto" defaultChecked />);
    const input = screen.getByRole('checkbox', { name: 'Acepto' });
    expect(input).toBeChecked();
    expect(input).toHaveClass('appearance-none', 'peer');
    expect(input).not.toHaveClass('accent-primary');
    expect(controlOf(input)).toHaveClass('size-10');
    expect(containerOf(input)).toHaveClass('size-4.5', 'rounded-xs', 'border-2', 'peer-checked:bg-primary');
    const halo = controlOf(input).querySelector('[data-selection-halo]');
    expect(halo).toHaveClass('rounded-full', 'peer-hover:opacity-(--md-sys-state-hover-state-layer-opacity)', 'peer-checked:text-primary');
    expect(halo).toHaveAttribute('aria-hidden', 'true');
  });

  it('el botón de opción es un círculo de 20 dp con punto que aparece al elegirlo', () => {
    render(<RadioControl aria-label="Sí" name="r" />);
    const input = screen.getByRole('radio', { name: 'Sí' });
    expect(input).toHaveClass('appearance-none', 'rounded-full');
    expect(containerOf(input)).toHaveClass('size-5', 'rounded-full', 'border-2');
    expect(controlOf(input).querySelector('.peer-checked\\:scale-100')).toHaveClass('size-2.5', 'scale-0');
  });

  it('sin halo (dentro de un elemento de menú con su propia capa) solo queda el contenedor; deshabilitado y con error cambian de color', () => {
    render(
      <>
        <CheckboxControl aria-label="En menú" halo={false} />
        <CheckboxControl aria-label="Inactiva" disabled />
        <CheckboxControl aria-label="Con error" invalid />
      </>,
    );
    const inMenu = screen.getByRole('checkbox', { name: 'En menú' });
    expect(controlOf(inMenu)).toHaveClass('size-5');
    expect(controlOf(inMenu).querySelector('[data-selection-halo]')).toBeNull();
    const disabled = screen.getByRole('checkbox', { name: 'Inactiva' });
    expect(disabled).toBeDisabled();
    expect(containerOf(disabled)).toHaveClass('border-on-surface/38');
    expect(controlOf(disabled).querySelector('[data-selection-halo]')).toBeNull();
    expect(containerOf(screen.getByRole('checkbox', { name: 'Con error' }))).toHaveClass('border-error');
  });

  it('Checkbox usa la anatomía de M3 y sigue cambiando con clic y con Espacio, con descripción y error accesibles', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [checked, setChecked] = useState(false);
      return <Checkbox label="Principal" checked={checked} onChange={setChecked} error={checked ? undefined : 'Elige una'} />;
    }
    render(<Harness />);
    const box = screen.getByRole('checkbox', { name: 'Principal' });
    expect(containerOf(box)).toHaveClass('size-4.5', 'rounded-xs', 'border-error');
    expect(box).toHaveAccessibleDescription('Elige una');
    await user.click(screen.getByText('Principal'));
    expect(box).toBeChecked();
    box.focus();
    await user.keyboard(' ');
    expect(box).not.toBeChecked();
  });

  it('Checkbox de solo lectura no cambia', async () => {
    const onChange = vi.fn();
    render(<Checkbox label="Bloqueada" checked={false} onChange={onChange} readOnly />);
    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Bloqueada' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('RadioGroup pinta cada opción con RadioControl y las flechas mueven la selección', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [value, setValue] = useState<'a' | 'b'>('a');
      return <RadioGroup legend="Tipo" options={[{ value: 'a', label: 'Uno' }, { value: 'b', label: 'Dos' }]} value={value} onChange={setValue} />;
    }
    render(<Harness />);
    const first = screen.getByRole('radio', { name: 'Uno' });
    expect(screen.getByRole('group', { name: 'Tipo' })).toBeInTheDocument();
    expect(containerOf(first)).toHaveClass('size-5', 'rounded-full');
    expect(controlOf(first)).toHaveClass('size-10');
    first.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Dos' })).toBeChecked();
  });

  it('YesNoField sin valor controlado (defaultChecked) también usa RadioControl', async () => {
    render(<YesNoField label="¿Requiere transporte?" name="transporte" />);
    const yes = screen.getByRole('radio', { name: 'Sí' });
    expect(containerOf(yes)).toHaveClass('size-5', 'rounded-full');
    await userEvent.setup().click(yes);
    expect(yes).toBeChecked();
  });

  it('el menú de FilterChip usa casillas de M3 sin halo propio (la fila lleva la capa de estado)', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FilterChip label="Estado" options={[{ value: 'a', label: 'Activa' }]} selection={[]} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: /Estado/ }));
    const option = screen.getByRole('checkbox', { name: 'Activa' });
    expect(containerOf(option)).toHaveClass('size-4.5', 'rounded-xs');
    expect(controlOf(option).querySelector('[data-selection-halo]')).toBeNull();
    await user.click(option);
    expect(onChange).toHaveBeenCalledWith(['a']);
  });

  it('ningún componente de libs/ ni de apps/ pinta una casilla o un radio nativo fuera de selection-control.tsx', () => {
    const src = resolve(import.meta.dirname, '../../..');
    const found: string[] = [];
    const walk = (folder: string): void => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== 'node_modules' && entry.name !== 'dist') walk(path);
        } else if (entry.name.endsWith('.tsx') && !entry.name.includes('.test.') && entry.name !== 'selection-control.tsx') {
          if (/type=["'](checkbox|radio)["']/.test(readFileSync(path, 'utf8'))) found.push(relative(src, path));
        }
      }
    };
    walk(join(src, 'libs'));
    walk(join(src, 'apps'));
    expect(found, 'usa CheckboxControl o RadioControl de @suite/ui').toEqual([]);
  });
});
