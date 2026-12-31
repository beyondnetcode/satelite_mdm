import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from './Button.tsx';
import { DateField } from './DateField.tsx';
import { SelectField, TextAreaField, TextField } from './Fields.tsx';
import { resetLocaleForTesting } from './i18n.tsx';
import { ModalDialog } from './ModalDialog.tsx';
import { EmptyCell } from './patterns/DataTable.tsx';
import { SnackbarProvider, useSnackbar } from './Snackbar.tsx';

describe('Button en estado pending', () => {
  it('conserva el relleno, muestra un indicador oculto al lector y bloquea el reenvío sin usar disabled', () => {
    const onClick = vi.fn();
    render(
      <Button variant="filled" pending onClick={onClick}>
        Iniciando sesión…
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Iniciando sesión…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).not.toBeDisabled();
    expect(button).toHaveClass('bg-primary', 'text-on-primary');
    expect(button.className).toContain('aria-disabled:not-data-pending:text-on-surface/38');
    const spinner = button.querySelector('svg');
    expect(spinner).toHaveAttribute('aria-hidden', 'true');
    // Con movimiento reducido el giro se apaga: solo gira bajo `motion-safe`.
    expect(spinner?.getAttribute('class')).toContain('motion-safe:animate-spin');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('sin pending no pinta indicador y el clic llega; el aria-disabled real conserva el estilo atenuado', () => {
    const onClick = vi.fn();
    render(
      <Button variant="filled" aria-disabled onClick={onClick}>
        Guardar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Guardar' });
    expect(button).not.toHaveAttribute('data-pending');
    expect(button.querySelector('svg')).toBeNull();
    expect(button.className).toContain('aria-disabled:not-data-pending:text-on-surface/38');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('Etiqueta de campo obligatorio', () => {
  it('muestra «(obligatorio)» visible en todos los campos, sin asterisco, y es el nombre accesible (UX-SIL-001 §3.12, RP-10)', () => {
    render(
      <>
        <TextField label="Usuario" required />
        <SelectField label="Inquilino" required options={[]} />
        <TextAreaField label="Motivo" required />
        <TextField label="Notas" />
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Usuario (obligatorio)' })).toBeRequired();
    expect(screen.getByRole('combobox', { name: 'Inquilino (obligatorio)' })).toBeRequired();
    expect(screen.getByRole('textbox', { name: 'Motivo (obligatorio)' })).toHaveAttribute('aria-required', 'true');
    expect(screen.getByRole('textbox', { name: 'Notas' })).not.toBeRequired();
    expect(screen.queryByText('*')).not.toBeInTheDocument();
    expect(screen.getByText('Usuario (obligatorio)')).toBeVisible();
    expect(screen.getByText('Inquilino (obligatorio)')).toBeVisible();
  });

  it('sigue al idioma elegido, como la marca de la celda sin dato y el formato de la fecha (G-727)', () => {
    resetLocaleForTesting('en');
    try {
      render(
        <>
          <TextField label="User" required />
          <DateField label="Date" required />
          <EmptyCell />
        </>,
      );
      expect(screen.getByRole('textbox', { name: 'User (required)' })).toBeRequired();
      expect(screen.getByRole('textbox', { name: 'Date (required)' })).toHaveAttribute('placeholder', 'dd/mm/yyyy');
      expect(screen.getByText('No data')).toBeInTheDocument();
      expect(screen.queryByText(/obligatorio|Sin dato/)).not.toBeInTheDocument();
    } finally {
      resetLocaleForTesting();
    }
  });

  it('TextField acepta `invalid` sin mensaje propio: aria-invalid y la descripción que se le pase', () => {
    render(
      <>
        <p id="motivo">Datos incorrectos</p>
        <TextField label="Usuario" invalid aria-describedby="motivo" />
      </>,
    );
    const field = screen.getByRole('textbox', { name: 'Usuario' });
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription('Datos incorrectos');
  });
});

describe('Snackbar: el temporizador se pausa con el puntero y con el foco (WCAG 2.2.1)', () => {
  function Trigger() {
    const { show } = useSnackbar();
    return (
      <button type="button" onClick={() => show({ text: 'Guardado' })}>
        Mostrar
      </button>
    );
  }
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function open(): HTMLElement {
    render(
      <SnackbarProvider>
        <Trigger />
      </SnackbarProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar' }));
    return screen.getByText('Guardado').parentElement!;
  }

  it('se cierra a los 6 s si nadie lo toca', () => {
    open();
    act(() => void vi.advanceTimersByTime(5900));
    expect(screen.getByText('Guardado')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.queryByText('Guardado')).not.toBeInTheDocument();
  });

  it('con el puntero encima no se cierra y, al salir, continúa con el tiempo que quedaba', () => {
    const bar = open();
    act(() => void vi.advanceTimersByTime(4000));
    fireEvent.mouseEnter(bar);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Guardado')).toBeInTheDocument();
    fireEvent.mouseLeave(bar);
    act(() => void vi.advanceTimersByTime(1900));
    expect(screen.getByText('Guardado')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.queryByText('Guardado')).not.toBeInTheDocument();
  });

  it('con el foco dentro no se cierra y al salir el foco se reanuda', () => {
    const bar = open();
    const close = screen.getByRole('button', { name: 'Cerrar' });
    fireEvent.focusIn(close);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Guardado')).toBeInTheDocument();
    fireEvent.focusOut(close, { relatedTarget: document.body });
    expect(bar).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(6100));
    expect(screen.queryByText('Guardado')).not.toBeInTheDocument();
  });
});

describe('ModalDialog: nombre y cierre por el fondo', () => {
  function Basic({ onClose }: { onClose: () => void }) {
    return (
      <ModalDialog open onClose={onClose} title="Confirmar">
        <p>Contenido</p>
      </ModalDialog>
    );
  }

  it('el diálogo se nombra por su título visible (aria-labelledby), no con una copia en aria-label', () => {
    render(<Basic onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'Confirmar' });
    expect(dialog).not.toHaveAttribute('aria-label');
    expect(dialog.getAttribute('aria-labelledby')).toBe(screen.getByRole('heading', { name: 'Confirmar' }).id);
  });

  it('cierra solo si pulsar y soltar ocurren en el fondo; arrastrar desde dentro no cierra', () => {
    const onClose = vi.fn();
    render(<Basic onClose={onClose} />);
    const dialog = screen.getByRole('dialog');
    fireEvent.pointerDown(screen.getByText('Contenido'));
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
