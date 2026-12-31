import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { startTransition, useActionState } from 'react';
import { describe, expect, it } from 'vitest';

/** Más que el tramo de 5 ms tras el que React cede el turno: lo que tarda un componente corriente con la CPU ocupada. */
function busy(): void {
  const end = performance.now() + 8;
  while (performance.now() < end);
}

function Slow({ text }: { readonly text: string }) {
  busy();
  return <li>{text}</li>;
}

function Form() {
  const [result, submit] = useActionState<string>(() => Promise.resolve('Error'), 'Vacío');
  return (
    <>
      <button type="button" onClick={() => startTransition(submit)}>
        Enviar
      </button>
      <ul>
        {Array.from({ length: 6 }, (_, i) => (
          <Slow key={i} text={`${result} ${String(i)}`} />
        ))}
      </ul>
    </>
  );
}

/** Lo asegura `vitest.setup.ts`: sin ello, una aserción síncrona tras un clic falla solo con la máquina cargada (G-722). */
describe('tras una interacción, React ya terminó de pintar', () => {
  it('aunque el pintado necesite varios turnos', async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(screen.getByText('Error 5')).toBeInTheDocument();
  });
});
