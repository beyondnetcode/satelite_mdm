import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandingContext, DEFAULT_BRANDING, brandInitials, type Branding } from './branding.tsx';
import { Logo, versionForBackground } from './Logo.tsx';

const ACME: Branding = { companyName: 'Acme Logística S.A.', productName: 'Acme Suite', logoUrl: null, brandColor: '#123456' };

function withBranding(branding: Branding, node: React.ReactNode) {
  return <BrandingContext value={branding}>{node}</BrandingContext>;
}

describe('versionForBackground (anexo A1 §11.3)', () => {
  it.each([
    ['light', 'color'],
    ['dark', 'negative'],
    ['brand', 'negative'],
    ['monochrome', 'mono'],
  ] as const)('sobre %s usa la versión %s', (background, version) => {
    expect(versionForBackground(background)).toBe(version);
  });
});

describe('brandInitials', () => {
  it.each([
    ['Acme Logística S.A.', 'AL'],
    ['mi empresa', 'ME'],
    ['  Ñandú  ', 'Ñ'],
    ['', '·'],
  ])('«%s» → «%s»', (name, initials) => {
    expect(brandInitials(name)).toBe(initials);
  });
});

describe('Logo del tenant (Studio, D-053)', () => {
  it('sin anfitrión usa la marca neutra: iniciales de «Mi empresa», sin ningún logotipo de empresa', () => {
    const { container } = render(<Logo shape="isotype" background="light" size="bar" informative />);
    expect(screen.getByRole('img', { name: DEFAULT_BRANDING.companyName })).toHaveAttribute('data-source', 'tenant-initials');
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('ME');
  });

  it('decorativo por defecto: oculto a los lectores de pantalla', () => {
    const { container } = render(<Logo shape="isotype" background="brand" size="bar" />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('las iniciales toman el color de marca del tenant en la versión en color', () => {
    const { container } = render(withBranding(ACME, <Logo shape="isotype" background="light" size="bar" />));
    expect(container.textContent).toBe('AL');
    expect(container.querySelector('rect')?.getAttribute('fill')).toBe(ACME.brandColor);
  });

  it('con logotipo propio lo muestra, y la versión negativa es un filtro CSS sobre la misma imagen', () => {
    const branding = { ...ACME, logoUrl: 'data:image/png;base64,AAAA' };
    const negative = render(withBranding(branding, <Logo shape="stacked" background="dark" size="panel" />));
    const root = negative.container.firstElementChild;
    expect(root).toHaveAttribute('data-source', 'tenant-logo');
    expect(root).toHaveAttribute('data-version', 'negative');
    expect(negative.container.querySelector('img')?.getAttribute('src')).toBe(branding.logoUrl);
    expect(negative.container.querySelector('img')?.style.filter).toBe('brightness(0) invert(1)');
    negative.unmount();
    const color = render(withBranding(branding, <Logo shape="stacked" background="light" size="panel" />));
    expect(color.container.querySelector('img')?.style.filter).toBe('');
  });

  it('el apilado sin logotipo lleva el nombre de la empresa bajo las iniciales', () => {
    const { container } = render(withBranding(ACME, <Logo shape="stacked" background="light" size="panel" />));
    expect(container.textContent).toContain('Acme Logística S.A.');
  });

  it('reserva su proporción para no desplazar el contenido', () => {
    const { container } = render(<Logo shape="isotype" background="light" size="bar" />);
    expect((container.firstElementChild as HTMLElement).style.aspectRatio).toBe('1 / 1');
  });
});
