import type { TenantBranding as Branding } from '@suite/studio';
import { BrandingContext } from '@suite/ui';
import { useEffect, type ReactNode } from 'react';

/**
 * Aplica la marca del tenant (D-053): la entrega a `@suite/ui` (logotipo, nombre del producto, título de la pestaña) y pinta
 * el token `brand` con su color. Al desmontarse devuelve el token al de la hoja de estilos.
 */
export function TenantBranding({ branding, children }: { readonly branding: Branding; readonly children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    if (branding.brandColor === null) return;
    root.style.setProperty('--md-sys-color-brand', branding.brandColor);
    return () => {
      root.style.removeProperty('--md-sys-color-brand');
    };
  }, [branding.brandColor]);
  return <BrandingContext value={branding}>{children}</BrandingContext>;
}
