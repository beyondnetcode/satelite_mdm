/**
 * Textos de marca por omisión (anexo A1 §11.7). Ya no llevan datos de ninguna empresa: el nombre del producto y de la empresa
 * los configura cada tenant en Studio (D-053) y los entrega `BrandingContext` de `@suite/ui`. Estos son los de la marca neutra.
 */
export const BRAND_TEXTS = {
  suite: 'Suite',
  /** Nombre accesible del enlace de la marca en la cabecera (lleva al inicio). */
  homeLink: 'Suite, inicio',
} as const;

/** Nombre accesible del enlace de la marca para un producto. */
export function homeLinkLabel(productName: string): string {
  return `${productName}, inicio`;
}
