import { localized } from '@suite/ui';

/** Textos de la entrada a MDM: el inicio de sesión de prueba y los avisos de acceso del gateway (G-703). */
export const SIGN_IN_TEXTS = localized({
  es: {
    documentTitle: 'Iniciar sesión',
    chooseTenant: 'Elige la empresa (tenant) a la que entras.',
    unknownUser: 'No reconocemos ese usuario. Elige uno de «Usuarios de prueba».',
    userNotInTenant: (tenant: string) => `Ese usuario no pertenece a ${tenant}: elige uno de sus «Usuarios de prueba».`,
    enterTenant: (tenant: string) => `Entra a ${tenant}`,
    otherTenantSession: (tenant: string) => `Tu sesión abierta es de ${tenant}: para abrir MDM con la organización que eligió la suite, inicia sesión de nuevo.`,
    failed: 'No pudimos iniciar sesión',
    tenant: 'Empresa (tenant)',
    tenantLocked: 'La eligió la suite al abrir MDM.',
    user: 'Usuario',
    submit: 'Iniciar sesión',
    prototypeNote: 'Prototipo: los usuarios son de prueba y no corresponden a cuentas reales.',
    product: 'MDM · Datos Maestros',
    heading: 'Inicia sesión',
    intro: 'Usa tu usuario de prueba para entrar a MDM.',
    testUsers: 'Usuarios de prueba',
    chooseTenantFirst: 'Elige primero la empresa (tenant)',
    testUsersOf: (tenant: string) => `Usuarios de prueba de ${tenant}`,
    noTestUsers: 'Este tenant no tiene usuarios de prueba en MDM.',
    userOption: (name: string) => `Usar a ${name}`,
  },
  en: {
    documentTitle: 'Sign in',
    chooseTenant: 'Choose the company (tenant) you are signing in to.',
    unknownUser: 'We do not recognize that user. Choose one from “Test users”.',
    userNotInTenant: (tenant: string) => `That user does not belong to ${tenant}: choose one of its “Test users”.`,
    enterTenant: (tenant: string) => `Sign in to ${tenant}`,
    otherTenantSession: (tenant: string) => `Your open session belongs to ${tenant}: to open MDM with the organization the suite chose, sign in again.`,
    failed: 'We could not sign you in',
    tenant: 'Company (tenant)',
    tenantLocked: 'The suite chose it when opening MDM.',
    user: 'User',
    submit: 'Sign in',
    prototypeNote: 'Prototype: the users are test users and do not correspond to real accounts.',
    product: 'MDM · Master Data',
    heading: 'Sign in',
    intro: 'Use your test user to sign in to MDM.',
    testUsers: 'Test users',
    chooseTenantFirst: 'Choose the company (tenant) first',
    testUsersOf: (tenant: string) => `Test users of ${tenant}`,
    noTestUsers: 'This tenant has no test users in MDM.',
    userOption: (name: string) => `Use ${name}`,
  },
});

/** Por qué no se pudo entrar (`/mdm/acceso?motivo=`), como lo dice el gateway. */
const REASONS_ES: Readonly<Record<string, string>> = {
  'sin-acceso': 'Tu usuario no tiene un perfil de MDM en esta organización. Pídelo al administrador de tu organización.',
  'ums-no-disponible': 'UMS no está disponible en este momento. Vuelve a intentarlo en unos minutos.',
  expirada: 'Tu sesión venció. Entra de nuevo desde el lanzador de la suite.',
  error: 'El acceso no se completó. Entra de nuevo desde el lanzador de la suite.',
};
const REASONS_EN: Readonly<Record<string, string>> = {
  'sin-acceso': 'Your user has no MDM profile in this organization. Ask your organization’s administrator for one.',
  'ums-no-disponible': 'UMS is not available right now. Try again in a few minutes.',
  expirada: 'Your session expired. Sign in again from the suite launcher.',
  error: 'Access was not completed. Sign in again from the suite launcher.',
};

export const ACCESS_ROUTE_TEXTS = localized({
  es: {
    unavailableTitle: 'MDM no está disponible',
    unavailableText: 'No pudimos leer tu sesión de la suite. Vuelve a intentarlo en unos minutos.',
    closedTitle: 'Cerraste sesión en MDM',
    closedText: 'Tu sesión de la suite sigue abierta en el lanzador.',
    deniedTitle: 'No pudiste entrar a MDM',
    reasons: REASONS_ES,
    defaultReason: 'El acceso no se completó. Entra de nuevo desde el lanzador de la suite.',
  },
  en: {
    unavailableTitle: 'MDM is not available',
    unavailableText: 'We could not read your suite session. Try again in a few minutes.',
    closedTitle: 'You signed out of MDM',
    closedText: 'Your suite session is still open in the launcher.',
    deniedTitle: 'You could not sign in to MDM',
    reasons: REASONS_EN,
    defaultReason: 'Access was not completed. Sign in again from the suite launcher.',
  },
});

export const DRAFT_PREVIEW_TEXTS = localized({
  es: {
    region: 'Vista previa de la marca',
    notice: 'Vista previa del borrador de la marca: solo la ves tú.',
    exit: 'Salir de la vista previa',
  },
  en: {
    region: 'Brand preview',
    notice: 'Preview of the brand draft: only you can see it.',
    exit: 'Exit preview',
  },
});
