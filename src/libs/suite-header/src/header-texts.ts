import { localized, pick } from '@suite/ui';

/** Textos exactos de la cabecera común de la suite (anexo A1 §1, §3, §4 y §11). */
export const HEADER_TEXTS = localized({
  es: {
    /** Enlace para saltar bloques, primero en el orden de foco (WCAG 2.4.1). */
    skipLink: 'Ir al contenido principal',
    /** Nombre accesible del botón de ayuda. */
    helpLabel: 'Ayuda',
    help: 'La ayuda no está disponible en el prototipo.',
    signOut: 'Cerrar sesión',
    /** Entrada del menú de cuenta que lleva a la pantalla de cambio de contraseña. */
    changePassword: 'Cambiar contraseña',
    /** Nombre accesible del avatar que abre el menú de cuenta. */
    account: (fullName: string) => `Cuenta de ${fullName}`,
    /** Salir de un sistema con cambios sin guardar (anexo A1 §4). */
    leave: {
      title: '¿Salir sin guardar?',
      body: 'Tienes cambios sin guardar. Si sales ahora, se perderán.',
    },
  },
  en: {
    skipLink: 'Skip to main content',
    helpLabel: 'Help',
    help: 'Help is not available in the prototype.',
    signOut: 'Sign out',
    changePassword: 'Change password',
    account: (fullName: string) => `${fullName}'s account`,
    leave: {
      title: 'Leave without saving?',
      body: 'You have unsaved changes. If you leave now, they will be lost.',
    },
  },
});

/**
 * Textos del cambio de perfil de un sistema (S-03 de A1 generalizado por UX-SIL-001-A2 §3.3): «Elige tu perfil de SIL». El
 * perfil vigente es por sistema (ADR-0287) y cada opción nombra rol, sede y unidad.
 */
export function sitePickerTexts(systemCode: string) {
  return pick({
    es: {
      title: `Elige tu perfil de ${systemCode}`,
      supportText: `Tienes más de un perfil en ${systemCode}. Elige con cuál vas a trabajar.`,
      legend: `Perfil de ${systemCode}`,
      cancel: 'Cancelar',
      /** «Cambiar» dentro del sistema o desde «Tu sesión»; desde el inicio, «Abrir {sigla}» (§3.3). */
      change: 'Cambiar',
      open: `Abrir ${systemCode}`,
      failed: 'No se pudo cambiar el perfil. Sigues con el anterior.',
      retry: 'Reintentar',
    },
    en: {
      title: `Choose your ${systemCode} profile`,
      supportText: `You have more than one profile in ${systemCode}. Choose the one you will work with.`,
      legend: `${systemCode} profile`,
      cancel: 'Cancel',
      change: 'Switch',
      open: `Open ${systemCode}`,
      failed: 'The profile could not be switched. You are still using the previous one.',
      retry: 'Retry',
    },
  });
}
