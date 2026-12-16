import { compileTheme, themeStyleSheet } from '@sil/ui-tokens';
import { brandKitBranding, brandKitTheme, type BrandKit } from '@suite/studio';
import { BrandingContext } from '@suite/ui';
import { useEffect, useMemo, type ReactNode } from 'react';

/**
 * Hojas del tema del tenant aplicadas ahora, con su texto. Se aplican por CSSOM (`adoptedStyleSheets`), no con un
 * `<style>` en línea: la CSP de producción (`style-src 'self'`, sin `unsafe-inline`) bloquea el segundo y no el primero
 * (MDM-SEC-08, G-674). El texto se guarda aparte para poder consultarlo sin depender de cómo serializa el navegador.
 */
const appliedSheets = new Map<CSSStyleSheet, string>();

/** Adopta la hoja en el documento y devuelve cómo retirarla. */
function adoptTenantSheet(css: string): () => void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  appliedSheets.set(sheet, css);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return () => {
    appliedSheets.delete(sheet);
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet);
  };
}

/** El texto de la hoja del tenant adoptada en el documento, o `null` si no hay ninguna. */
export function appliedTenantStyleSheet(): string | null {
  const sheet = document.adoptedStyleSheets.find((item) => appliedSheets.has(item));
  return sheet === undefined ? null : (appliedSheets.get(sheet) ?? null);
}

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
 * - el tema (colores de M3 de claro y oscuro, esquinas, forma de los botones, tipografía) como una hoja adoptada por CSSOM
 *   que redefine las variables `--md-sys-*` que ya leen todos los componentes (compatible con la CSP, G-674);
 * - el favicon;
 * - logotipos y nombres, que `@suite/ui` toma de `BrandingContext`.
 * Al desmontarse deja todo como lo dejó la plataforma.
 */
export function TenantTheme({ kit, children }: { readonly kit: BrandKit; readonly children: ReactNode }) {
  const css = useMemo(() => tenantStyleSheet(kit), [kit]);
  const branding = useMemo(() => brandKitBranding(kit), [kit]);
  useEffect(() => {
    if (css === '') return;
    return adoptTenantSheet(css);
  }, [css]);
  useEffect(() => applyFavicon(kit.assets.favicon), [kit.assets.favicon]);
  return <BrandingContext value={branding}>{children}</BrandingContext>;
}
