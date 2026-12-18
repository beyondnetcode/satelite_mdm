import { localized } from '@suite/ui';

/** Textos exactos del bloque «Tu sesión», del chip de contexto y del cambio de perfil (UX-SIL-001-A2 §3.2 a §3.4). */
export const SESSION_TEXTS = localized({
  es: {
    title: 'Tu sesión',
    company: 'Empresa:',
    organization: 'Organización:',
    workSite: 'Sede de trabajo:',
    change: 'Cambiar',
    changeWorkSite: 'Cambiar sede de trabajo',
    profile: 'Perfil:',
    sites: 'Sedes:',
    businessUnit: 'Unidad:',
    current: '(actual)',
    changeProfile: (systemCode: string) => `Cambiar perfil de ${systemCode}`,
    validity: (issuedAt: string, expiresAt: string) => `Sesión iniciada a las ${issuedAt}; vence a las ${expiresAt}.`,
    /** El nombre accesible del chip empieza por su texto visible (WCAG 2.5.3). */
    chip: (text: string) => `${text}, ver tu sesión`,
    switched: (systemCode: string, label: string) => `Ahora trabajas en ${systemCode} como ${label}.`,
    switchFailed: 'No se pudo cambiar el perfil. Sigues con el anterior.',
    retry: 'Reintentar',
  },
  en: {
    title: 'Your session',
    company: 'Company:',
    organization: 'Organization:',
    workSite: 'Work site:',
    change: 'Switch',
    changeWorkSite: 'Switch work site',
    profile: 'Profile:',
    sites: 'Sites:',
    businessUnit: 'Unit:',
    current: '(current)',
    changeProfile: (systemCode: string) => `Switch ${systemCode} profile`,
    validity: (issuedAt: string, expiresAt: string) => `Session started at ${issuedAt}; expires at ${expiresAt}.`,
    chip: (text: string) => `${text}, view your session`,
    switched: (systemCode: string, label: string) => `You are now working in ${systemCode} as ${label}.`,
    switchFailed: 'The profile could not be switched. You are still using the previous one.',
    retry: 'Retry',
  },
});
