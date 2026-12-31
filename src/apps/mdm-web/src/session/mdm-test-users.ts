import { mdmRoleLabel } from '@mdm/contracts';
// No del índice de `@suite/ui`: arrastra el generador de color, que Node no carga, y Playwright se queda sin pruebas (G-723).
import { getLocale, pick } from '@suite/ui/locale';
import type { MdmTestUser } from './mdm-session.ts';

/**
 * PERSONAS DE PRUEBA DEL ACCESO MOCK (D-051, D-056). Viven aparte de la sesión para que un build de producción, que no
 * incluye el acceso de prueba (`mock-access.ts`, MDM-SEC-03, G-669), no las empaquete: solo las importa la pantalla de
 * acceso, que el build descarta. `scripts/build-seguro.mjs` comprueba en `dist/` que no quedó ninguna.
 */

// Sin efectos: si nadie usa la lista, el empaquetador descarta también las llamadas (build sin acceso de prueba).
/* @__NO_SIDE_EFFECTS__ */
function person(id: string, fullName: string, tenant: string, mdm: Pick<MdmTestUser, 'role'>): MdmTestUser {
  const words = fullName.split(' ');
  const initials = words.slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('');
  return { id, fullName, firstName: words[0] ?? fullName, initials, tenant, ...mdm };
}

/**
 * Personas ficticias de MDM, cada una de un tenant (D-056), con un perfil de MDM para todo su tenant, sin sede (D-059). Son los mismos casos que el mock de la suite (`suite-mock`,
 * `test-users.ts`), con su mismo usuario, para entrar con la misma persona en la Shell y en MDM: los de Doukast con concesión
 * de MDM y su variante en cada cliente (Ransa, solo la administradora). Doukast suma una persona por cada rol propio de MDM
 * que la suite no reparte (SU-MDM-01). Aceros Arequipa está suspendido en la suite y no tiene personas. Solo existen en el mock.
 */
export const MDM_TEST_USERS: readonly MdmTestUser[] = [
  // Doukast, el tenant interno: los casos de la suite y el superadministrador de la plataforma (D-015 de `satelite_ssm`).
  person('rosa.medina', 'Rosa Medina', 'DOUKAST', { role: 'ANALISTA_DATOS_MAESTROS' }),
  person('carlos.vega', 'Carlos Vega', 'DOUKAST', { role: 'CONSULTOR' }),
  person('gabriela.rios', 'Gabriela Ríos', 'DOUKAST', { role: 'CONSULTOR' }),
  person('admin.plataforma', 'Andrés Cárdenas', 'DOUKAST', { role: 'ANALISTA_DATOS_MAESTROS' }),
  // Roles de MDM que la suite aún no concede a nadie.
  person('jorge.paredes', 'Jorge Paredes', 'DOUKAST', { role: 'RESPONSABLE_MDM' }),
  person('lucia.ramos', 'Lucía Ramos', 'DOUKAST', { role: 'INTEGRADOR_ERP' }),
  person('marta.quispe', 'Marta Quispe', 'DOUKAST', { role: 'RESPONSABLE_GEOGRAFIA' }),
  // Acme Logística.
  person('monica.aguilar', 'Mónica Aguilar', 'ACME', { role: 'ANALISTA_DATOS_MAESTROS' }),
  person('fernando.rivas', 'Fernando Rivas', 'ACME', { role: 'CONSULTOR' }),
  person('veronica.llanos', 'Verónica Llanos', 'ACME', { role: 'CONSULTOR' }),
  // Alicorp.
  person('lucia.medina', 'Lucía Medina', 'ALICORP', { role: 'ANALISTA_DATOS_MAESTROS' }),
  person('ricardo.paredes', 'Ricardo Paredes', 'ALICORP', { role: 'CONSULTOR' }),
  person('irene.vargas', 'Irene Vargas', 'ALICORP', { role: 'CONSULTOR' }),
  // Leche Gloria.
  person('elena.castro', 'Elena Castro', 'GLORIA', { role: 'ANALISTA_DATOS_MAESTROS' }),
  person('miguel.flores', 'Miguel Flores', 'GLORIA', { role: 'CONSULTOR' }),
  person('martin.quispe', 'Martín Quispe', 'GLORIA', { role: 'CONSULTOR' }),
  // Ransa: solo su administradora tiene MDM.
  person('natalia.cruz', 'Natalia Cruz', 'RANSA', { role: 'CONSULTOR' }),
];

export function findTestUser(id: string): MdmTestUser | undefined {
  const normalized = id.trim().toLowerCase();
  return MDM_TEST_USERS.find((user) => user.id === normalized);
}

/** Las personas de prueba de un tenant, en el orden del mock. */
export function testUsersOf(tenantCode: string): MdmTestUser[] {
  return MDM_TEST_USERS.filter((user) => user.tenant === tenantCode);
}

/** La persona de ese tenant, o `undefined`: fuera de su tenant la cuenta no existe (como `findTestUserIn` de la suite). */
export function findTestUserIn(tenantCode: string, id: string): MdmTestUser | undefined {
  const found = findTestUser(id);
  return found?.tenant === tenantCode ? found : undefined;
}

export function describeTestUser(user: MdmTestUser): string {
  // Un perfil para todo el tenant: MDM no se segmenta por sede (D-059).
  return `${mdmRoleLabel(user.role, getLocale())} · ${pick({ es: 'todo el tenant', en: 'whole tenant' })}`;
}
