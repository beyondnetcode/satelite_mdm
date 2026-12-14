import type { CSSProperties, ReactNode } from 'react';

/**
 * ÚNICO ARCHIVO QUE SE SUSTITUYE CUANDO LLEGUE EL LOGOTIPO OFICIAL EN VECTOR (G-194, anexo A1 §11.2 y §11.3).
 *
 * ACTIVO PROVISIONAL AUTORIZADO. Los dos PNG de esta carpeta son los logotipos publicados en
 * https://www.organizacion.com.pe/wp-content/themes/organizacion/images/, cuyo uso en el prototipo autorizó el
 * propietario. Se usan SIN EDITAR (mismos bytes que el original) y SOLO a tamaño pequeño, sin ampliar:
 *  - `logo_organizacion.png`, 103 × 120 px: logotipo apilado en color (isotipo azul + «ORG» en negro);
 *  - `logo_organizacion_footer.png`, 124 × 96 px: isotipo en BLANCO sobre transparente (versión para fondos oscuros).
 * Son de baja resolución y no vectoriales: por eso los tamaños de `Logo.tsx` no superan 1× (96 y 120 dp).
 *
 * Derivaciones de visualización (CSS; no modifican el archivo): la versión negativa del apilado es el mismo PNG
 * con `brightness(0) invert(1)`; la monocroma, con `brightness(0)`; el isotipo en color es el PNG blanco usado
 * como máscara y teñido con `brand` (`#0f3e67`, el color del isotipo oficial). Todo es provisional.
 *
 * Para sustituirlo por el SVG maestro: reemplaza el `dibujo` de cada forma (y borra los PNG), conserva las
 * firmas y las proporciones; `Logo`, el componente de la aplicación y las pantallas no cambian.
 *
 * Entregables que siguen faltando (`apps/suite-web/PROTOTIPO.md`): SVG maestro apilado y horizontal, versiones negativa y
 * monocroma oficiales, isotipo vectorial, favicon (`.ico`, `apple-touch-icon`, iconos de aplicación), manual de
 * marca y la autorización escrita de uso.
 */
export const LOGO_IS_PLACEHOLDER = false;

/** Cómo se obtuvo el activo; la interfaz lo expone para que revisiones y pruebas lo distingan del oficial. */
export const ASSET_SOURCE = 'png-provisional-organizacion.com.pe' as const;

const STACKED_LOGO = new URL('./logo_organizacion.png', import.meta.url).href;
const WHITE_ISOTYPE = new URL('./logo_organizacion_footer.png', import.meta.url).href;

/** Versión cromática: en color (fondos claros), negativa blanca (sobre `brand` y en oscuro) o monocroma. */
export type ColorVersion = 'color' | 'negative' | 'mono';

/** Forma: isotipo solo o apilada (isotipo sobre «ORG»). La horizontal no existe todavía (G-194). */
export type LogoShape = 'isotype' | 'stacked';

export interface LogoAsset {
  /** Proporción ancho / alto del dibujo, para reservar el espacio sin saltos de maquetación (CLS). */
  readonly aspectRatio: string;
  readonly drawing: (color: ColorVersion) => ReactNode;
}

function Image({ source, filter }: { readonly source: string; readonly filter?: string }) {
  return <img src={source} alt="" draggable={false} className="size-full object-contain" {...(filter === undefined ? {} : { style: { filter: filter } })} />;
}

/** El isotipo blanco como máscara: toma el color de `brand` o del texto actual, con la forma del PNG. */
function TintedIsotype({ background }: { readonly background: string }) {
  const style: CSSProperties = {
    backgroundColor: background,
    maskImage: `url(${WHITE_ISOTYPE})`,
    WebkitMaskImage: `url(${WHITE_ISOTYPE})`,
    maskRepeat: 'no-repeat',
    WebkitMaskRepeat: 'no-repeat',
    maskSize: 'contain',
    WebkitMaskSize: 'contain',
    maskPosition: 'center',
    WebkitMaskPosition: 'center',
  };
  return <span className="block size-full" style={style} />;
}

export const ASSETS: Readonly<Record<LogoShape, LogoAsset>> = {
  isotype: {
    aspectRatio: '124 / 96',
    drawing: (color) => {
      if (color === 'negative') return <Image source={WHITE_ISOTYPE} />;
      return <TintedIsotype background={color === 'color' ? 'var(--md-sys-color-brand)' : 'currentColor'} />;
    },
  },
  stacked: {
    aspectRatio: '103 / 120',
    drawing: (color) => {
      if (color === 'negative') return <Image source={STACKED_LOGO} filter="brightness(0) invert(1)" />;
      if (color === 'mono') return <Image source={STACKED_LOGO} filter="brightness(0)" />;
      return <Image source={STACKED_LOGO} />;
    },
  },
};
