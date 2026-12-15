import { compileTheme, themeStyleSheet } from '@sil/ui-tokens';
import { brandKitBranding, brandKitTheme, type BrandKit } from '@suite/studio';
import { BrandingContext } from '@suite/ui';
import { useEffect, useMemo, type ReactNode } from 'react';

const STYLE_ID = 'tenant-theme';

/** La hoja del tenant: el tema compilado y, si subió su fuente, su `@font-face` (autoalojada, ADR-0165 §2.8). */
export function tenantStyleSheet(kit: BrandKit): string {
  const css = themeStyleSheet(compileTheme(brandKitTheme(kit)));
  const font = kit.typography.typeface === 'custom' ? kit.typography.customFont : null;
  if (font === null) return css;
  const face = `@font-face {\n  font-family: '${font.family}';\n  src: url('${font.dataUrl}');\n  font-display: swap;\n}`;
  return css === '' ? face : `${face}\n\n${css}`;
}

/** Pone (o retira, con `null`) el favicon del tenant y devuelve cómo dejar el anterior. */
function applyFavicon(href: string | null): () => void {
  const link = document.head.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (href === null) return () => undefined;
  if (link === null) {
    const created = Object.assign(document.createElement('link'), { rel: 'icon', href });
    document.head.append(created);
    return () => created.remove();
  }
  const previous = link.getAttribute('href');
  link.href = href;
  return () => {
    if (previous === null) link.removeAttribute('href');
    else link.setAttribute('href', previous);
  };
}

/**
 * Aplica la MARCA DEL TENANT a toda la aplicación (white labeling, D-054), sin recompilar ni desplegar:
 * - el tema (colores de M3 de claro y oscuro, esquinas, forma de los botones, tipografía) como una hoja que redefine las
 *   variables `--md-sys-*` que ya leen todos los componentes;
 * - el favicon;
 * - logotipos y nombres, que `@suite/ui` toma de `BrandingContext`.
 * Al desmontarse deja todo como lo dejó la plataforma.
 */
export function TenantTheme({ kit, children }: { readonly kit: BrandKit; readonly children: ReactNode }) {
  const css = useMemo(() => tenantStyleSheet(kit), [kit]);
  const branding = useMemo(() => brandKitBranding(kit), [kit]);
  useEffect(() => {
    if (css === '') return;
    const style = Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: css });
    document.head.append(style);
    return () => style.remove();
  }, [css]);
  useEffect(() => applyFavicon(kit.assets.favicon), [kit.assets.favicon]);
  return <BrandingContext value={branding}>{children}</BrandingContext>;
}
