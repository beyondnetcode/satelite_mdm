/**
 * Lecturas que la web hace sola (SU-30, RV-SUITE-001 RS-21; F-37 del registro externo de la revisión de la suite).
 *
 * Regla de RS-21: solo la actividad de la persona (teclas, clics, `input`, `change`) mantiene viva la sesión; el tráfico automático no.
 * El gateway no desliza la inactividad con una petición marcada con `X-Suite-Background`. Hasta ahora solo el sondeo de novedades
 * y el de la campana pedían la marca; cualquier otro REFRESCO de lo ya cargado —el de React Query al volver el foco a la ventana
 * (`refetchOnWindowFocus`), al reconectar, por intervalo o tras invalidar— viajaba sin ella y renovaba la sesión: una pestaña olvidada
 * con la bandeja abierta no vencía nunca si alguien cambiaba de ventana.
 *
 * Aquí se recuerda qué lecturas son refrescos por su `AbortSignal`, que React Query crea por petición y que los transportes de cada
 * sistema entregan tal cual a `createGatewayFetch`. La carga inicial de una consulta (sin datos ni errores aún) sigue contando, como
 * el sondeo de novedades y la campana desde RS-21: suele ser fruto de un clic o de escribir una dirección. SU-30 solo fija los plazos
 * (8 h y 30 min); qué cuenta como actividad lo decidirá el ADR de G-1847. Una lectura que la persona pide explícitamente (un botón
 * «Actualizar», «Cargar más») también va marcada, pero el clic o la tecla ya cuentan como actividad (`POST /api/auth/activity`).
 *
 * Si algo de esto deja de funcionar (otra versión de React Query sin `client` en el contexto, una ruta que no pase por
 * `defaultQueryOptions`, un transporte que no entregue la señal), la lectura no se marca y renueva la sesión como antes de F-37:
 * nunca la acorta. Las marcas viven en el `WeakSet` de cada copia de esta librería: quien marca (el cliente de React Query) y quien
 * lee la marca (`createGatewayFetch`) tienen que estar en el mismo build, como hoy en SIL y en MDM.
 *
 * Sin React ni dependencias: el contexto de la consulta y el cliente se describen por su forma; cada sistema lo conecta a su cliente.
 */

/** Las `AbortSignal` de los refrescos en curso. Débil: la señal y su marca desaparecen con la petición. */
const backgroundSignals = new WeakSet<AbortSignal>();

/** Las funciones ya envueltas: React Query vuelve a pasar por sus opciones por defecto y no deben envolverse dos veces. */
const wrapped = new WeakSet<object>();

/** Marca la lectura de esta señal como refresco automático: viajará con `X-Suite-Background`. */
export function markBackgroundSignal(signal: AbortSignal): void {
  backgroundSignals.add(signal);
}

/** Si la lectura de esta señal es un refresco automático marcado con `markBackgroundSignal`. */
export function isBackgroundSignal(signal: AbortSignal | null | undefined): boolean {
  return signal !== undefined && signal !== null && backgroundSignals.has(signal);
}

/** Lo que se lee del estado de una consulta de React Query. */
interface QueryStateShape {
  readonly dataUpdateCount: number;
  readonly errorUpdateCount: number;
}

/** Lo que se lee del contexto de la función de consulta de React Query (`QueryFunctionContext`). */
export interface QueryFunctionContextShape {
  readonly client?: { getQueryState(queryKey: never): QueryStateShape | undefined } | undefined;
  readonly queryKey: readonly unknown[];
}

/**
 * Si la consulta ya se resolvió alguna vez (con datos o con error): la lectura en curso es un refresco, no la carga inicial. Es la
 * misma regla que `isBackgroundRefresh` del sondeo de SIL y de la campana.
 */
export function isRefetch(context: QueryFunctionContextShape): boolean {
  const state = context.client?.getQueryState(context.queryKey as never);
  return state !== undefined && state.dataUpdateCount + state.errorUpdateCount > 0;
}

/**
 * Envuelve una función de consulta: en un refresco, marca la `signal` que la función lea del contexto. Se intercepta la lectura de
 * `signal` en vez de leerla aquí porque React Query anota quién la consume (`abortSignalConsumed`) y eso cambia cómo cancela: una
 * función que no la usa se comporta igual que antes. Idempotente: envolver dos veces devuelve la misma función.
 */
export function backgroundOnRefetch<C extends QueryFunctionContextShape, R>(queryFn: (context: C) => R): (context: C) => R {
  if (wrapped.has(queryFn)) return queryFn;
  const wrapper = (context: C): R => {
    if (!isRefetch(context)) return queryFn(context);
    const marking = new Proxy(context, {
      get(target, property, receiver) {
        const value: unknown = Reflect.get(target, property, receiver);
        if (property === 'signal' && value instanceof AbortSignal) markBackgroundSignal(value);
        return value;
      },
    });
    return queryFn(marking);
  };
  wrapped.add(wrapper);
  return wrapper;
}

/** Lo que se usa del cliente de React Query: el método que aplica sus opciones por defecto a cada consulta. */
interface DefaultingClient {
  defaultQueryOptions(options: never): object;
}

/**
 * Aplica `backgroundOnRefetch` a TODAS las consultas del cliente: se engancha en `defaultQueryOptions`, por donde React Query pasa las
 * opciones de cada `useQuery`, `useInfiniteQuery`, `fetchQuery` o `prefetchQuery` antes de usarlas. Así ninguna consulta nueva olvida
 * la marca. `skipToken` y las consultas sin función se dejan igual. Devuelve el mismo cliente.
 */
export function markRefetchesAsBackground<C extends DefaultingClient>(client: C): C {
  // El método original, tomado antes de reemplazarlo: el reemplazo lo llama y añade la envoltura.
  const original: (options: never) => object = client.defaultQueryOptions.bind(client);
  const defaultQueryOptions = (options: never): object => {
    const defaulted: { queryFn?: unknown } = original(options);
    if (typeof defaulted.queryFn === 'function') {
      defaulted.queryFn = backgroundOnRefetch(defaulted.queryFn as (context: QueryFunctionContextShape) => unknown);
    }
    return defaulted;
  };
  Object.defineProperty(client, 'defaultQueryOptions', { value: defaultQueryOptions, configurable: true, writable: true });
  return client;
}
