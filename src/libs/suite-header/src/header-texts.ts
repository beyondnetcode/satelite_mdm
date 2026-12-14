/** Textos exactos de la cabecera común de la suite (anexo A1 §1, §3, §4 y §11). */
export const HEADER_TEXTS = {
  /** Enlace para saltar bloques, primero en el orden de foco (WCAG 2.4.1). */
  skipLink: 'Ir al contenido principal',
  help: 'La ayuda no está disponible en el prototipo.',
  signOut: 'Cerrar sesión',
  /** Entrada del menú de cuenta que lleva a la pantalla de cambio de contraseña. */
  changePassword: 'Cambiar contraseña',
  /** Salir de un sistema con cambios sin guardar (anexo A1 §4). */
  leave: {
    title: '¿Salir sin guardar?',
    body: 'Tienes cambios sin guardar. Si sales ahora, se perderán.',
  },
} as const;

/**
 * Textos del cambio de perfil de un sistema (S-03 de A1 generalizado por UX-SIL-001-A2 §3.3): «Elige tu perfil de SIL». El
 * perfil vigente es por sistema (ADR-0287) y cada opción nombra rol, sede y unidad.
 */
export function sitePickerTexts(systemCode: string) {
  return {
    title: `Elige tu perfil de ${systemCode}`,
    supportText: `Tienes más de un perfil en ${systemCode}. Elige con cuál vas a trabajar.`,
    legend: `Perfil de ${systemCode}`,
    cancel: 'Cancelar',
    /** «Cambiar» dentro del sistema o desde «Tu sesión»; desde el inicio, «Abrir {sigla}» (§3.3). */
    change: 'Cambiar',
    open: `Abrir ${systemCode}`,
    failed: 'No se pudo cambiar el perfil. Sigues con el anterior.',
    retry: 'Reintentar',
  } as const;
}
