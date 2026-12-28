/**
 * ALCANCE DE LOS DATOS DE MDM: los datos se filtran SOLO por el tenant de la sesión (decisión del propietario 2026-12-18,
 * «en MDM no debe haber filtro por sede; el nivel de segmentación o filtro es por tenant», que deja sin efecto D-058).
 * Nunca se ve nada de otro tenant y no hay acotación por sede: las sedes son datos maestros del tenant.
 *
 * Con la API, el tenant lo pone el BFF a partir del JWT y el cliente NUNCA lo envía. Con el simulador, el tenant elige el
 * almacén (uno por tenant).
 */
export interface MdmScope {
  /** Código del tenant de la sesión (`DOUKAST`, `ORG`…). */
  readonly tenantCode: string;
}

/** Clave estable del alcance, para no mezclar cachés entre tenants. */
export function scopeKey(scope: MdmScope): string {
  return scope.tenantCode;
}
