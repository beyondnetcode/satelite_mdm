import { ALL_BUSINESS_UNITS, businessUnitText, type BusinessUnitRef, type SuiteProfile } from '@suite/contracts';

/**
 * «Todas las unidades» y el texto de la unidad viven en `@suite/contracts` desde WP-18 (UX-SIL-001-A2): también los usa la
 * etiqueta del perfil (`profileLabel`), que la cabecera no puede importar al revés. Se reexportan para no romper a quien los
 * tomaba de aquí.
 */
export { ALL_BUSINESS_UNITS, businessUnitText };

/**
 * La unidad del perfil tal como la recibe la cabecera: la del perfil o `null`. Una sesión de un emisor anterior no trae el
 * campo, y el contrato lo lee como «todas las unidades» (ausente = `null`); aquí se normaliza para que el sistema que monta la
 * cabecera no confunda «no la paso» con «el perfil no está acotado».
 */
export function profileBusinessUnit(profile: Pick<SuiteProfile, 'businessUnit'>): BusinessUnitRef | null {
  return profile.businessUnit ?? null;
}

/** Lo que la línea de ingreso necesita de `SignInDetails` (sin importarlo: el componente depende de este módulo, no al revés). */
interface SignInParts {
  readonly fullName: string;
  readonly roleLabel: string;
  readonly site: string;
  readonly businessUnit?: BusinessUnitRef | null;
}

/**
 * La línea de ingreso de la barra: «Nombre · Rol · Sede» o, si el sistema pasa la unidad del perfil, «Nombre · Rol · Sistema ·
 * Sede · Unidad». El sistema se nombra solo con la unidad porque la unidad es del perfil de ESE sistema (ADR-0296 D6.4).
 */
/**
 * La línea de contexto de la barra desde `medium` (UI-SUITE-001 §4.6, PS-11): «Rol · Sede» o «Rol · Sede · Unidad». El nombre
 * ya lo dicen el avatar y su menú, y el sistema va junto a la marca: con ellos la línea pasaba de 400 dp y se truncaba, y lo
 * que se perdía era la unidad, lo último. La línea completa sigue en el menú de cuenta.
 */
export function barContextLine(signIn: SignInParts): string {
  if (signIn.businessUnit === undefined) return `${signIn.roleLabel} · ${signIn.site}`;
  return `${signIn.roleLabel} · ${signIn.site} · ${businessUnitText(signIn.businessUnit)}`;
}

export function signInLine(signIn: SignInParts, systemName: string): string {
  if (signIn.businessUnit === undefined) return `${signIn.fullName} · ${signIn.roleLabel} · ${signIn.site}`;
  return `${signIn.fullName} · ${signIn.roleLabel} · ${systemName} · ${signIn.site} · ${businessUnitText(signIn.businessUnit)}`;
}
