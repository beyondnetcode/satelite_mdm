import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KeepHyphenated, revealWhenShown } from './reveal.tsx';

describe('KeepHyphenated', () => {
  it('no parte las palabras con guion y deja el texto igual', () => {
    render(
      <h2>
        <KeepHyphenated text="Solicitudes del expediente SIL-00011" />
      </h2>,
    );
    const heading = screen.getByRole('heading', { name: 'Solicitudes del expediente SIL-00011' });
    expect(screen.getByText('SIL-00011')).toHaveClass('whitespace-nowrap');
    expect(heading.querySelectorAll('.whitespace-nowrap')).toHaveLength(1);
  });

  it('sin guion no envuelve nada', () => {
    render(
      <h2>
        <KeepHyphenated text="Datos adicionales del servicio 2" />
      </h2>,
    );
    expect(screen.getByRole('heading').querySelector('span')).toBeNull();
  });
});

describe('revealWhenShown', () => {
  it('pide al panel que se vea entero, desplazando lo justo', () => {
    const panel = document.createElement('div');
    const scroll = vi.fn();
    panel.scrollIntoView = scroll;
    revealWhenShown(panel);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    expect(() => revealWhenShown(null)).not.toThrow();
  });
});
