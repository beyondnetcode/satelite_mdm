import { localized, pick } from '@suite/ui';

/**
 * Textos de marca por omisión (anexo A1 §11.7). Ya no llevan datos de ninguna empresa: el nombre del producto y de la empresa
 * los configura cada tenant en Studio (D-053) y los entrega `BrandingContext` de `@suite/ui`. Estos son los de la marca neutra.
 */
export const BRAND_TEXTS = localized({
  es: {
    suite: 'Suite',
    /** Nombre accesible del enlace de la marca en la cabecera (lleva al inicio). */
    homeLink: 'Suite, inicio',
  },
  en: {
    suite: 'Suite',
    homeLink: 'Suite, home',
  },
});

/** Nombre accesible del enlace de la marca para un producto. */
export function homeLinkLabel(productName: string): string {
  return pick({ es: `${productName}, inicio`, en: `${productName}, home` });
}
