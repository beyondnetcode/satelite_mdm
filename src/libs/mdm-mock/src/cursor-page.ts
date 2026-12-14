import { badRequest, unprocessable } from './errors.ts';

/*
 * Paginación por cursor de las colecciones nuevas del simulador (API-MDM-003 0.6.2: TL-01, IM-01 e IM-04; ADR-0261): `limit`
 * de 1 a 200, sin total, y un cursor opaco con el `id` de la última fila y la huella de los filtros. Un cursor de otra
 * consulta, ilegible o de otra versión es `400` `validation.cursor_invalid`, como `mdm-api`.
 */

const MAX_LIMIT = 200;
const VERSION = 1;

export interface CursorRequest {
  readonly limit: number;
  readonly cursor: string | null;
}

function lastIdOf(cursor: string, fingerprint: string): string {
  try {
    const payload: unknown = JSON.parse(atob(cursor));
    if (typeof payload === 'object' && payload !== null && 'v' in payload && 'k' in payload && 'f' in payload) {
      const { v, k, f } = payload;
      if (v === VERSION && typeof k === 'string' && f === fingerprint) return k;
    }
  } catch {
    // Ilegible: igual que un cursor de otra versión o de otros filtros.
  }
  return badRequest('validation.cursor_invalid');
}

export function checkLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) unprocessable('validation.limit_out_of_range');
}

/** Página de `all` (ya filtrada y en su orden total) tras el cursor. `filters` es todo lo que la consulta filtra u ordena. */
export function cursorPage<T extends { readonly id: string }>(all: readonly T[], request: CursorRequest, filters: unknown) {
  checkLimit(request.limit);
  const fingerprint = JSON.stringify(filters);
  const after = request.cursor === null ? null : lastIdOf(request.cursor, fingerprint);
  const start = after === null ? 0 : all.findIndex((item) => item.id === after) + 1;
  if (after !== null && start === 0) badRequest('validation.cursor_invalid');
  const items = all.slice(start, start + request.limit);
  const last = items.at(-1);
  const hasMore = start + items.length < all.length;
  return { items, hasMore, nextCursor: hasMore && last !== undefined ? btoa(JSON.stringify({ v: VERSION, k: last.id, f: fingerprint })) : null };
}
