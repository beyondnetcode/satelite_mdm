import { createContext, use } from 'react';

/**
 * Marca del tenant que pinta la interfaz (Studio, D-053). Ningún logotipo de empresa viaja en el código: el logotipo, los
 * nombres y el color los configura cada tenant en Studio y los entrega el anfitrión con `BrandingContext`. Sin anfitrión
 * que la entregue, se usa una marca neutra (`DEFAULT_BRANDING`).
 */
export interface Branding {
  /** Nombre de la empresa (tenant): de él salen las iniciales cuando no hay logotipo. */
  readonly companyName: string;
  /** Nombre del producto que se lee en la cabecera y en el título de la pestaña («Suite» por omisión). */
  readonly productName: string;
  /** Nombre de la instancia (white labeling, D-054), junto al producto; `null` u omitido: ninguno. */
  readonly instanceName?: string | null;
  /** Logotipo propio como URL (`data:` o `https:`); `null`: se dibujan las iniciales. */
  readonly logoUrl: string | null;
  /** Isotipo propio (el símbolo, cuadrado) para los espacios pequeños; `null` u omitido: el logotipo o las iniciales (D-054). */
  readonly isotypeUrl?: string | null;
  /** Color de marca `#rrggbb`: fondo de las iniciales y token `brand`; `null`: el token `brand` de la hoja de estilos. */
  readonly brandColor: string | null;
}

export const DEFAULT_BRANDING: Branding = { companyName: 'Mi empresa', productName: 'Suite', logoUrl: null, brandColor: null };

export const BrandingContext = createContext<Branding>(DEFAULT_BRANDING);

/** La marca vigente del tenant. */
export function useBranding(): Branding {
  return use(BrandingContext);
}

/** Hasta dos iniciales del nombre, en mayúsculas («Mi empresa» → «ME»); con un nombre vacío, «·». */
export function brandInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/u)
    .filter((word) => /\p{L}|\p{N}/u.test(word));
  const initials = words
    .slice(0, 2)
    .map((word) => /[\p{L}\p{N}]/u.exec(word)?.[0] ?? '')
    .join('');
  return initials.length === 0 ? '·' : initials.toLocaleUpperCase('es');
}
