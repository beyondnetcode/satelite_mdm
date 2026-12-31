import type { TenantRegion } from '@mdm/app';

/**
 * La región del tenant detrás del gateway (D-062 de SSM): la guarda `ssm-api` y MDM la lee en el mismo origen que la suite. El tenant no
 * se pide: lo pone el token.
 */
export const SUITE_REGION = '/api/ssm/v1/me/region';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** `null` si el tenant no eligió región o no se pudo leer: es comodidad y nunca impide trabajar. */
export async function fetchSuiteRegion(fetcher: typeof fetch = globalThis.fetch): Promise<TenantRegion | null> {
  try {
    const response = await fetcher(SUITE_REGION, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    const region = isObject(body) && isObject(body.region) ? body.region : null;
    const { countryCode, timeZone } = region ?? {};
    if (typeof countryCode !== 'string' || !/^[A-Z]{2}$/.test(countryCode)) return null;
    return typeof timeZone === 'string' ? { countryCode, timeZone } : { countryCode };
  } catch {
    return null;
  }
}
