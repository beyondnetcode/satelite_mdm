import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GuardedButton, GuardedIconButton } from './Guarded.tsx';

/*
 * Botones con guarda (UI-SIL-001 §«Guardas de acciones»): disponibles son botones de siempre; bloqueados siguen enfocables
 * (`aria-disabled`), no ejecutan nada y dicen el motivo y la salida en su descripción accesible, en el tooltip y, si cabe, debajo.
 */

const BLOCK = { reason: 'El expediente está en «En proceso»: solo se modifica en «Creado» o «Planificado».', exit: 'Si necesitas otro servicio, regístralo en un expediente nuevo.' };

describe('GuardedButton', () => {
  it('disponible: un botón normal que ejecuta su acción', async () => {
    const onClick = vi.fn();
    render(
      <GuardedButton blocked={null} onClick={onClick}>
        Modificar
      </GuardedButton>,
    );
    const button = screen.getByRole('button', { name: 'Modificar' });
    expect(button).not.toHaveAttribute('aria-disabled');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('bloqueado: enfocable, no ejecuta, con el motivo en el tooltip y la salida a la vista, y los dos como descripción', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <GuardedButton blocked={BLOCK} onClick={onClick}>
        Modificar
      </GuardedButton>,
    );
    const button = screen.getByRole('button', { name: 'Modificar' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    expect(button).toHaveAccessibleDescription(`${BLOCK.reason} ${BLOCK.exit}`);
    expect(screen.getByText(BLOCK.exit)).toBeVisible();
    // Con el foco del teclado aparece el globo con el motivo (WCAG 1.4.13).
    await user.tab();
    expect(button).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(BLOCK.reason);
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('bloqueado sin sitio debajo (`tooltip`): motivo y salida en el globo y en la descripción', async () => {
    const user = userEvent.setup();
    render(
      <GuardedButton blocked={BLOCK} exitPlacement="tooltip">
        Modificar
      </GuardedButton>,
    );
    const button = screen.getByRole('button', { name: 'Modificar' });
    expect(button).toHaveAccessibleDescription(`${BLOCK.reason} ${BLOCK.exit}`);
    expect(screen.queryByText(BLOCK.exit)).not.toBeInTheDocument();
    await user.tab();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(`${BLOCK.reason} ${BLOCK.exit}`);
  });

  it('un botón de envío bloqueado no envía el formulario', async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <GuardedButton type="submit" blocked={BLOCK}>
          Guardar
        </GuardedButton>
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe('GuardedIconButton', () => {
  it('disponible: el tooltip repite el nombre; bloqueado: el nombre sigue y la descripción dice motivo y salida', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <GuardedIconButton aria-label="Enviar al TMS la solicitud del servicio 1" blocked={null} onClick={onClick}>
        <span aria-hidden="true">›</span>
      </GuardedIconButton>,
    );
    await user.click(screen.getByRole('button', { name: 'Enviar al TMS la solicitud del servicio 1' }));
    expect(onClick).toHaveBeenCalledOnce();

    rerender(
      <GuardedIconButton aria-label="Enviar al TMS la solicitud del servicio 1" blocked={{ reason: 'No hay servicios pendientes de envío en esta solicitud.', exit: null }} onClick={onClick}>
        <span aria-hidden="true">›</span>
      </GuardedIconButton>,
    );
    const button = screen.getByRole('button', { name: 'Enviar al TMS la solicitud del servicio 1' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('No hay servicios pendientes de envío en esta solicitud.');
    await user.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
