import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SecondaryTabs } from './SecondaryTabs.tsx';

const ITEMS = [
  { id: 'todos', label: 'Todos' },
  { id: 'activos', label: 'Activos' },
  { id: 'cerrados', label: 'Cerrados' },
] as const;

type Id = (typeof ITEMS)[number]['id'];

function tabs(value: Id) {
  return <SecondaryTabs label="Estado" items={ITEMS} value={value} onChange={() => undefined} panelId="panel" baseId="t" />;
}

describe('SecondaryTabs (G-772)', () => {
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('trae a la vista la pestaña activa al montar y cuando cambia, sin mover la página', () => {
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    const { rerender } = render(tabs('cerrados'));
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(screen.getByRole('tab', { name: 'Cerrados' }));
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });

    rerender(tabs('activos'));
    expect(scroll).toHaveBeenCalledTimes(2);
    expect(scroll.mock.contexts[1]).toBe(screen.getByRole('tab', { name: 'Activos' }));
  });

  it('sin scrollIntoView en el entorno no falla', () => {
    expect(() => render(tabs('todos'))).not.toThrow();
  });
});
