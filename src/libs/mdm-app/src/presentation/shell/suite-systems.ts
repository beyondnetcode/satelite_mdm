import type { SwitchableSystem, SystemSwitcher } from '@suite/header';
import { useQuery } from '@tanstack/react-query';

/** Los sistemas de la sesión, tal como los publica la suite al lanzador (el mismo origen: MDM se sirve bajo `/mdm/`). */
export const SUITE_SYSTEMS_URL = '/api/ssm/v1/me/systems';

/**
 * Lee la respuesta de la suite: solo los sistemas disponibles con dirección de entrada, con la pista del tenant que
 * pone el lanzador. Lo que no se entiende se descarta: el menú queda con «Inicio de la suite» y nunca falla.
 */
export function switchableSystems(value: unknown, tenantCode: string): SwitchableSystem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw: unknown): SwitchableSystem[] => {
    if (typeof raw !== 'object' || raw === null) return [];
    const { code, name, entryUrl, availability } = raw as Record<string, unknown>;
    if (typeof code !== 'string' || typeof entryUrl !== 'string' || availability !== 'AVAILABLE') return [];
    let href: URL;
    try {
      href = new URL(entryUrl, globalThis.location.origin);
    } catch {
      return [];
    }
    href.searchParams.set('tenant_hint', tenantCode);
    return [{ code, name: typeof name === 'string' ? name : code, href: href.href }];
  });
}

/** «Cambiar de sistema» de la cabecera de MDM (D-037 de satelite_ssm). Sin la suite (simulador), solo el inicio. */
export function useSystemSwitcher(tenantCode: string): SystemSwitcher {
  const query = useQuery({
    queryKey: ['suite', 'sistemas', tenantCode] as const,
    queryFn: async (): Promise<unknown> => {
      const response = await fetch(SUITE_SYSTEMS_URL, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      return response.ok ? response.json() : [];
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
  return { suiteHome: `${globalThis.location.origin}/`, systems: query.data === undefined ? [] : switchableSystems(query.data, tenantCode) };
}
