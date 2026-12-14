/** Textos exactos del bloque «Tu sesión», del chip de contexto y del cambio de perfil (UX-SIL-001-A2 §3.2 a §3.4). */
export const SESSION_TEXTS = {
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
} as const;
