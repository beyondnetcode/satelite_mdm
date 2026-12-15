import type { ReactNode } from 'react';
import { brandInitials, type Branding } from './branding.tsx';

/**
 * Dibujo del logotipo a partir de la marca del tenant (Studio, D-053). El repositorio no lleva ningún logotipo de empresa:
 * si el tenant subió el suyo, se muestra tal cual (sin ampliarlo más allá de la caja); si no, sus iniciales sobre el color de
 * marca. Las versiones negativa y monocroma son visualizaciones CSS, sin editar la imagen.
 */
export const LOGO_IS_PLACEHOLDER = true;

/** Cómo se obtuvo el dibujo; la interfaz lo expone para que revisiones y pruebas lo distingan. */
export type AssetSource = 'tenant-logo' | 'tenant-initials';

/** Versión cromática: en color (fondos claros), negativa blanca (sobre `brand` y en oscuro) o monocroma. */
export type ColorVersion = 'color' | 'negative' | 'mono';

/** Forma: isotipo solo (cuadrado) o apilada (con el nombre de la empresa debajo). */
export type LogoShape = 'isotype' | 'stacked';

const FILTER: Readonly<Record<ColorVersion, string | undefined>> = { color: undefined, negative: 'brightness(0) invert(1)', mono: 'brightness(0)' };

function Initials({ branding, version }: { readonly branding: Branding; readonly version: ColorVersion }) {
  const brand = branding.brandColor ?? 'var(--md-sys-color-brand)';
  const onBrand = 'var(--md-sys-color-on-brand)';
  const filled = version === 'color';
  const ink = version === 'negative' ? onBrand : 'currentColor';
  return (
    <svg viewBox="0 0 40 40" className="size-full" aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="10" fill={filled ? brand : 'none'} stroke={filled ? 'none' : ink} strokeWidth={filled ? 0 : 2} />
      <text x="20" y="21" textAnchor="middle" dominantBaseline="middle" fontSize="16" fontWeight="600" fill={filled ? onBrand : ink} fontFamily="inherit">
        {brandInitials(branding.companyName)}
      </text>
    </svg>
  );
}

/** El dibujo del logotipo y su origen. La caja (proporción y tamaño) la pone `Logo`. */
export function drawLogo(shape: LogoShape, branding: Branding, version: ColorVersion): { readonly source: AssetSource; readonly drawing: ReactNode } {
  const filter = FILTER[version];
  // El isotipo propio manda en la forma cuadrada; si no lo hay, el logotipo (D-054).
  const image = shape === 'isotype' ? (branding.isotypeUrl ?? branding.logoUrl) : branding.logoUrl;
  if (image !== null) {
    return {
      source: 'tenant-logo',
      drawing: (
        <img
          src={image}
          alt=""
          draggable={false}
          className="size-full object-contain"
          {...(filter === undefined ? {} : { style: { filter } })}
        />
      ),
    };
  }
  if (shape === 'isotype') return { source: 'tenant-initials', drawing: <Initials branding={branding} version={version} /> };
  return {
    source: 'tenant-initials',
    drawing: (
      <span className="flex size-full flex-col items-center justify-center gap-1">
        <span className="aspect-square h-3/4">
          <Initials branding={branding} version={version} />
        </span>
        <span className="max-w-full truncate text-label-small" style={version === 'color' && branding.brandColor !== null ? { color: branding.brandColor } : undefined}>
          {branding.companyName}
        </span>
      </span>
    ),
  };
}

/** Proporción ancho / alto de cada forma, para reservar el espacio sin saltos de maquetación (CLS). */
export const ASPECT_RATIO: Readonly<Record<LogoShape, string>> = { isotype: '1 / 1', stacked: '4 / 5' };
