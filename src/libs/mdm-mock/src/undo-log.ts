/*
 * Registro de deshacer del almacén del mock: la transacción del API, en memoria. Antes de una escritura guarda una
 * copia SUPERFICIAL de cada objeto, arreglo y colección alcanzable; si la escritura falla, devuelve a cada uno sus
 * propiedades o elementos de entonces. Restaura en el sitio, sin cambiar la identidad de nada: quien retenga un
 * registro (otro módulo del mock, una prueba) sigue viendo el objeto vivo. Lo creado durante la escritura queda
 * desenganchado al restaurar a su padre.
 */

type Saved =
  | { readonly kind: 'array'; readonly target: unknown[]; readonly items: unknown[] }
  | { readonly kind: 'map'; readonly target: Map<unknown, unknown>; readonly entries: Array<readonly [unknown, unknown]> }
  | { readonly kind: 'set'; readonly target: Set<unknown>; readonly items: unknown[] }
  | { readonly kind: 'date'; readonly target: Date; readonly time: number }
  | { readonly kind: 'object'; readonly target: object; readonly fields: Record<string, unknown> };

function save(value: object): Saved {
  if (Array.isArray(value)) {
    const target: unknown[] = value;
    return { kind: 'array', target, items: [...target] };
  }
  if (value instanceof Map) return { kind: 'map', target: value, entries: [...value] };
  if (value instanceof Set) return { kind: 'set', target: value, items: [...value] };
  if (value instanceof Date) return { kind: 'date', target: value, time: value.getTime() };
  return { kind: 'object', target: value, fields: { ...value } };
}

/** Los valores que cuelgan del guardado, para seguir recorriendo. */
function children(saved: Saved): Iterable<unknown> {
  switch (saved.kind) {
    case 'array':
    case 'set':
      return saved.items;
    case 'map':
      return saved.entries.flat();
    case 'date':
      return [];
    case 'object':
      return Object.values(saved.fields);
  }
}

/** Devuelve a un objeto plano sus campos de entonces: quita los añadidos y repone los demás. */
function restoreFields(target: object, fields: Record<string, unknown>): void {
  for (const key of Object.keys(target)) if (!(key in fields)) Reflect.deleteProperty(target, key);
  Object.assign(target, fields);
}

function restore(saved: Saved): void {
  switch (saved.kind) {
    case 'array':
      saved.target.splice(0, saved.target.length, ...saved.items);
      return;
    case 'map':
      saved.target.clear();
      saved.entries.forEach(([key, value]) => saved.target.set(key, value));
      return;
    case 'set':
      saved.target.clear();
      saved.items.forEach((item) => saved.target.add(item));
      return;
    case 'date':
      saved.target.setTime(saved.time);
      return;
    case 'object':
      restoreFields(saved.target, saved.fields);
      return;
  }
}

/**
 * Guarda el estado de todo lo alcanzable desde `roots` y devuelve la función que lo restaura. Los objetos congelados
 * no se guardan (no pueden haber cambiado), pero sí se recorren sus hijos.
 */
export function captureState(roots: Iterable<object>): () => void {
  const log: Saved[] = [];
  const seen = new Set<object>();
  const pending: unknown[] = [...roots];
  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value !== 'object' || value === null || seen.has(value)) continue;
    seen.add(value);
    const saved = save(value);
    if (!Object.isFrozen(value)) log.push(saved);
    for (const child of children(saved)) if (typeof child === 'object' && child !== null) pending.push(child);
  }
  return () => {
    for (const saved of log) restore(saved);
  };
}
