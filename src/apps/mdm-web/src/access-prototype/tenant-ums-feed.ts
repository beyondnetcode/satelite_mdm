import { useEffect, useState } from 'react';
import { DEMO_TENANT, MDM_FUNCTIONS, TENANT_ROLES, TENANT_UMS_ASSIGNMENTS, type ManifestRole, type MdmFunctionCode, type TenantUmsAssignment } from './access-data.ts';

declare global {
  interface ImportMetaEnv {
    /** Solo en modo simulado: dónde responde el UMS del tenant simulado (el servidor de desarrollo de la shell de SSM). */
    readonly VITE_PROTO_UMS_TENANT_URL?: string;
  }
}

/**
 * Lo que MDM obtiene del UMS del tenant: los roles propios y las asignaciones de MDM y, si lo publica la consola de UMS de SSM,
 * si el tenant tiene `UMS` contratado. `seed`: los datos de partida comunes a los tres prototipos; `ssm`: lo que publicó la
 * consola de UMS del shell de SSM (G-145 de `satelite_ssm`).
 */
export interface TenantUmsData {
  readonly source: 'seed' | 'ssm';
  readonly roles: readonly ManifestRole[];
  readonly assignments: readonly TenantUmsAssignment[];
  /** Solo con `ssm`: la contratación de `UMS` que decidió SSM. */
  readonly umsContracted: boolean | null;
  readonly publishedAt: string | null;
}

export const SEED_TENANT_UMS: TenantUmsData = { source: 'seed', roles: TENANT_ROLES, assignments: TENANT_UMS_ASSIGNMENTS, umsContracted: null, publishedAt: null };

/** El UMS del tenant simulado: `VITE_PROTO_UMS_TENANT_URL` o, sin ella, el servidor de desarrollo de la shell de SSM. */
export const TENANT_UMS_URL: string = import.meta.env.VITE_PROTO_UMS_TENANT_URL ?? 'http://127.0.0.1:4200/__prototipo/ums-tenant';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const MDM_CODES: readonly string[] = MDM_FUNCTIONS.map((item) => item.code);
const isMdmFunction = (code: unknown): code is MdmFunctionCode => typeof code === 'string' && MDM_CODES.includes(code);

function roleOf(value: unknown): ManifestRole | null {
  if (!isRecord(value) || value.application !== 'MDM' || typeof value.roleId !== 'string' || typeof value.name !== 'string' || !Array.isArray(value.functions)) return null;
  return { code: value.roleId, name: value.name, functions: value.functions.filter(isMdmFunction) };
}

function assignmentOf(value: unknown): TenantUmsAssignment | null {
  if (!isRecord(value) || value.application !== 'MDM' || typeof value.userId !== 'string' || typeof value.role !== 'string') return null;
  if (value.branchId !== null && typeof value.branchId !== 'string') return null;
  return { userId: value.userId, branchId: value.branchId, role: value.role };
}

const present = <T,>(item: T | null): item is T => item !== null;

/**
 * Lo que publicó la consola de UMS, reducido a lo de MDM del tenant del token. `null` si no es del tenant DEMO o no tiene la
 * forma esperada: MDM sigue con los datos de partida. Funciones que MDM no publica en su manifiesto no conceden nada.
 */
export function parseTenantUms(value: unknown): TenantUmsData | null {
  if (!isRecord(value) || value.tenantCode !== DEMO_TENANT.code || typeof value.umsContracted !== 'boolean' || typeof value.publishedAt !== 'string') return null;
  if (!Array.isArray(value.tenantRoles) || !Array.isArray(value.assignments)) return null;
  return {
    source: 'ssm',
    roles: value.tenantRoles.map(roleOf).filter(present),
    assignments: value.assignments.map(assignmentOf).filter(present),
    umsContracted: value.umsContracted,
    publishedAt: value.publishedAt,
  };
}

/** Consulta al UMS del tenant simulado; sin respuesta válida, `null`. */
export async function fetchTenantUms(url: string = TENANT_UMS_URL, fetcher: typeof fetch = globalThis.fetch): Promise<TenantUmsData | null> {
  try {
    const response = await fetcher(url, { cache: 'no-store' });
    return response.ok ? parseTenantUms(await response.json()) : null;
  } catch {
    return null;
  }
}

/** Cada cuánto vuelve a consultar: así lo que se cambia en la consola de UMS llega sin recargar MDM. */
const REFRESH_MS = 4000;

/**
 * El UMS del tenant que ve el prototipo: consulta al montar, al volver a la pestaña y cada pocos segundos. Mientras no responde,
 * los datos de partida. En las pruebas no consulta: no hay servidor.
 */
export function useTenantUms(): TenantUmsData {
  const [data, setData] = useState<TenantUmsData>(SEED_TENANT_UMS);
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return undefined;
    let alive = true;
    const refresh = () => {
      void fetchTenantUms().then((next) => {
        if (!alive) return;
        setData((current) => (next === null ? (current.source === 'seed' ? current : SEED_TENANT_UMS) : JSON.stringify(next) === JSON.stringify(current) ? current : next));
      });
    };
    refresh();
    const timer = globalThis.setInterval(refresh, REFRESH_MS);
    globalThis.addEventListener('focus', refresh);
    return () => {
      alive = false;
      globalThis.clearInterval(timer);
      globalThis.removeEventListener('focus', refresh);
    };
  }, []);
  return data;
}
