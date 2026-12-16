/**
 * Cabeceras de seguridad que exige ADR-0165 §2.2 en la respuesta que sirve la aplicación. Hoy las aplica
 * `vite preview` (para probar el build bajo la política real); el servidor que sirva la SPA en producción
 * está sin decidir (G-150) y debe emitir las mismas, más `Strict-Transport-Security`, que solo tiene
 * sentido tras TLS y por eso no va aquí.
 *
 * La CSP no lleva `unsafe-inline` ni `unsafe-eval`: todo script y toda hoja vienen del propio origen
 * (el build no incrusta nada), las fuentes se autoalojan (ADR-0165 §2.8) y los estilos que React fija por
 * `style` se aplican por CSSOM, que `style-src 'self'` permite. El tema del tenant también va por CSSOM
 * (`adoptedStyleSheets`, `TenantTheme.tsx`) y su fuente propia llega como `data:` (por eso `font-src data:`).
 * Sin nonce ni hash: no hay nada inline que firmar. Si algún día se incrusta un script, deberá entrar con hash
 * o nonce, no relajando esta política. Los logotipos del tenant por URL https externa quedan bloqueados por
 * `img-src` (residual G-675).
 *
 * El build la escribe además en un `<meta http-equiv>` de `index.html` (`CSP_META`): así rige donde se aloje el
 * estático aunque ese servidor no emita la cabecera (G-674). En `<meta>` no vale `frame-ancestors`; esa directiva
 * y las demás cabeceras las debe emitir el servidor (G-150).
 */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

/** La misma CSP sin `frame-ancestors`, que un `<meta http-equiv>` no admite: la escribe el build en `index.html`. */
export const CSP_META: string = (SECURITY_HEADERS['Content-Security-Policy'] ?? '')
  .split('; ')
  .filter((directive) => !directive.startsWith('frame-ancestors'))
  .join('; ');
