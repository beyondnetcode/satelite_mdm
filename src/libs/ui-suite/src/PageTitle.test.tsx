import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it } from 'vitest';
import { PageTitle } from './PageTitle.tsx';

const HELP = { summary: 'El régimen es el marco legal de la operación.' } as const;

describe('PageTitle: título con su ayuda al lado (D-1061)', () => {
  it('el ⓘ va después del título, fuera del h1: el nombre del encabezado es solo el título', async () => {
    const user = userEvent.setup();
    render(<PageTitle help={HELP}>Tipos de operación</PageTitle>);
    const heading = screen.getByRole('heading', { level: 1, name: 'Tipos de operación' });
    const help = screen.getByRole('button', { name: 'Qué es esta pantalla' });
    expect(heading).not.toContainElement(help);
    expect(heading.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.parentElement).toContainElement(help);
    await user.click(help);
    expect(screen.getByText(HELP.summary)).toBeVisible();
  });

  it('conserva ref, tabIndex y clases del h1; sin ayuda pinta solo el h1', () => {
    const ref = createRef<HTMLHeadingElement>();
    const { rerender } = render(
      <PageTitle ref={ref} tabIndex={-1} className="pt-2 text-headline-small outline-none" help={HELP}>
        Naves
      </PageTitle>,
    );
    expect(ref.current).toBe(screen.getByRole('heading', { level: 1, name: 'Naves' }));
    expect(ref.current).toHaveAttribute('tabindex', '-1');
    expect(ref.current).toHaveClass('pt-2', 'text-headline-small', 'outline-none');
    rerender(<PageTitle className="text-headline-small">Naves</PageTitle>);
    expect(screen.queryByRole('button', { name: 'Qué es esta pantalla' })).not.toBeInTheDocument();
  });
});
