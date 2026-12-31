import { ModalDialog } from '@suite/ui';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { FormSheet } from './FormSheet.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

function sheet(pending: boolean, pendingLabel?: string) {
  return (
    <FormSheet title="Importar" formId="f" submitLabel="Previsualizar" {...(pendingLabel === undefined ? {} : { pendingLabel })} onSubmit={() => undefined} pending={pending} dirty={false} onClose={() => undefined}>
      <p>Contenido</p>
    </FormSheet>
  );
}

describe('FormSheet: texto del botón mientras se envía', () => {
  it('dice «Guardando…» por omisión', () => {
    render(sheet(true));
    expect(screen.getByRole('button', { name: 'Guardando…' })).toHaveAttribute('aria-busy', 'true');
  });

  it('usa el texto de progreso propio de la acción, como «Analizando el archivo…» al previsualizar', () => {
    render(sheet(true, 'Analizando el archivo…'));
    expect(screen.getByRole('button', { name: 'Analizando el archivo…' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardando…' })).toBeNull();
  });

  it('sin envío en curso muestra el verbo de la acción', () => {
    render(sheet(false, 'Analizando el archivo…'));
    expect(screen.getByRole('button', { name: 'Previsualizar' })).toBeInTheDocument();
  });
});

describe('FormSheet: Escape con cambios sin guardar (G-774)', () => {
  const withNested = (nested: boolean) => (
    <FormSheet title="Asignar" formId="f" submitLabel="Asignar" onSubmit={() => undefined} pending={false} dirty onClose={() => undefined}>
      <button type="button">Propio</button>
      <ModalDialog title="Calendario" open={nested} onClose={() => undefined}>
        <button type="button">Anidado</button>
      </ModalDialog>
    </FormSheet>
  );

  it('el suyo pide confirmación; el de un diálogo anidado no', async () => {
    const user = userEvent.setup();
    const { rerender } = render(withNested(true));
    screen.getByRole('button', { name: 'Anidado' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('¿Descartar los cambios sin guardar?')).not.toBeInTheDocument();

    rerender(withNested(false));
    screen.getByRole('button', { name: 'Propio' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.getByText('¿Descartar los cambios sin guardar?')).toBeInTheDocument();
  });
});
