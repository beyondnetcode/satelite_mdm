import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ASSET_SOURCE } from './assets.tsx';
import { Logo, versionForBackground } from './Logo.tsx';

describe('versionPorFondo (anexo A1 §11.3)', () => {
  it.each([
    ['light', 'color'],
    ['dark', 'negative'],
    ['brand', 'negative'],
    ['monochrome', 'mono'],
  ] as const)('sobre %s usa la versión %s', (background, version) => {
    expect(versionForBackground(background)).toBe(version);
  });
});

describe('Logo', () => {
  it('informativo: nombre accesible «ORG»', () => {
    render(<Logo shape="stacked" background="light" size="panel" informative />);
    expect(screen.getByRole('img', { name: 'ORG' })).toBeInTheDocument();
  });

  it('decorativo por defecto: oculto a los lectores de pantalla', () => {
    const { container } = render(<Logo shape="isotype" background="brand" size="bar" />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('declara su origen provisional (G-194) y la versión elegida por el fondo', () => {
    const { container } = render(<Logo shape="stacked" background="dark" size="minimum" />);
    expect(ASSET_SOURCE).toBe('png-provisional-organizacion.com.pe');
    const root = container.firstElementChild;
    expect(root).toHaveAttribute('data-source', ASSET_SOURCE);
    expect(root).toHaveAttribute('data-version', 'negative');
    expect(root).toHaveAttribute('data-shape', 'stacked');
  });

  it('el apilado negativo y el monocromo son visualizaciones CSS del mismo PNG, sin editarlo', () => {
    const negative = render(<Logo shape="stacked" background="brand" size="panel" />);
    expect(negative.container.querySelector('img')?.style.filter).toBe('brightness(0) invert(1)');
    negative.unmount();
    const color = render(<Logo shape="stacked" background="light" size="panel" />);
    expect(color.container.querySelector('img')?.style.filter).toBe('');
  });

  it('el isotipo negativo es la imagen blanca y el de color se tiñe con el token brand, sin valores crudos', () => {
    const negative = render(<Logo shape="isotype" background="dark" size="bar" />);
    expect(negative.container.querySelector('img')?.getAttribute('src')).toContain('logo_organizacion_footer.png');
    negative.unmount();
    const color = render(<Logo shape="isotype" background="light" size="bar" />);
    expect(color.container.innerHTML).toContain('var(--md-sys-color-brand)');
  });

  it('reserva su proporción para no desplazar el contenido al cargar la imagen', () => {
    const { container } = render(<Logo shape="isotype" background="light" size="bar" />);
    expect((container.firstElementChild as HTMLElement).style.aspectRatio).toBe('124 / 96');
  });
});
