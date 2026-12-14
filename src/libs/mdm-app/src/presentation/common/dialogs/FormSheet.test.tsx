import { render, screen } from '@testing-library/react';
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
