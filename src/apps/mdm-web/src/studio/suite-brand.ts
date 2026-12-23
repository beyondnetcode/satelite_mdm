import { EMPTY_BRANDING_RECORD, parseBrandingRecord, type BrandingRecord } from '@suite/studio';

/**
 * La marca del tenant detrás del gateway (D-059 de SSM, D-065): la guarda `ssm-api` y MDM la lee en el mismo origen que la
 * suite. El tenant no se pide: lo pone el token. En este navegador solo queda una copia de lo publicado, la misma que usa la
 * Shell, para pintar sin esperar a la red y si la suite no responde.
 */
export const SUITE_BRAND = '/api/ssm/v1/me/brand';

/** La clave de la copia que comparten las aplicaciones servidas en el origen de la suite. */
export const brandCacheKey = (tenantCode: string): string => `studio.v1.${tenantCode}.branding-server`;

/** Lo último que dio el servidor para un tenant, con su `ETag` para no volver a bajar lo mismo. */
export interface SuiteBrand {
  readonly tag: string | null;
  readonly record: BrandingRecord;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function readCachedBrand(tenantCode: string): BrandingRecord {
  try {
    return parseBrandingRecord(JSON.parse(globalThis.localStorage.getItem(brandCacheKey(tenantCode)) ?? 'null')) ?? EMPTY_BRANDING_RECORD;
  } catch {
    return EMPTY_BRANDING_RECORD;
  }
}

function writeCachedBrand(tenantCode: string, record: BrandingRecord): void {
  try {
    const text = JSON.stringify(record);
    // Sin cambios no se escribe: así no se avisa a las demás pestañas en cada lectura.
    if (globalThis.localStorage.getItem(brandCacheKey(tenantCode)) !== text) globalThis.localStorage.setItem(brandCacheKey(tenantCode), text);
  } catch {
    // Almacén lleno o bloqueado: solo se pierde la copia.
  }
}

/**
 * Lee lo publicado. `null` si no se pudo —la suite no responde, o se entró a MDM sin pasar por ella y el gateway aún no tiene
 * su subticket (G-725)—: la marca es comodidad y nunca impide trabajar.
 */
export async function fetchSuiteBrand(tenantCode: string, last: SuiteBrand | null, fetcher: typeof fetch = globalThis.fetch): Promise<SuiteBrand | null> {
  try {
    const response = await fetcher(SUITE_BRAND, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(typeof last?.tag === 'string' ? { 'If-None-Match': last.tag } : {}) },
    });
    if (response.status === 304) return last;
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (!isObject(body)) return null;
    const record = parseBrandingRecord({ schema: 1, published: body.kit, draft: null, revision: body.revision, publishedAt: body.publishedAt, draftSavedAt: null });
    if (record === null) return null;
    writeCachedBrand(tenantCode, record);
    return { tag: response.headers.get('ETag'), record };
  } catch {
    return null;
  }
}
