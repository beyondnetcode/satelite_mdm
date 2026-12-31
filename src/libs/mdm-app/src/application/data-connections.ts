import { use, useCallback, useRef, useState } from 'react';
import { useDemoEdge, type DemoEdgeStatus, type NewKey } from './demo-edge-client.ts';
import { DemoEdgeGatewayContext, useMdmGateway } from './gateway-context.ts';
import { useTenantCountry } from './tenant-region.ts';
import type { DatabaseTarget } from '../domain/database-target.ts';
import {
  brokerOf,
  normalizedDraft,
  parseBook,
  usesWebhook,
  withCall,
  withRealCalls,
  withResent,
  withoutConnection,
  type ConnectionBook,
  type ConnectionCall,
  type ConnectionDraft,
  type DataConnection,
} from '../domain/data-connection.ts';
import { HEALTHY, healthAfter, overlappingKey, wasDelivered, type DeliveryHealth, type WebhookDelivery } from '../domain/webhook-delivery.ts';

/** Una clave por tenant, como el resto de Studio (D-053): dos tenants nunca comparten conexiones. */
export function connectionsKey(tenantCode: string): string {
  return `studio.v1.${tenantCode}.app.MDM.conexiones`;
}

/** Las conexiones guardadas del tenant. */
export function readBook(tenantCode: string): ConnectionBook {
  try {
    return parseBook(JSON.parse(globalThis.localStorage.getItem(connectionsKey(tenantCode)) ?? 'null') as unknown);
  } catch {
    return parseBook(null);
  }
}

function writeBook(tenantCode: string, book: ConnectionBook): void {
  try {
    globalThis.localStorage.setItem(connectionsKey(tenantCode), JSON.stringify(book));
  } catch {
    // Almacén bloqueado o lleno: el prototipo sigue en memoria.
  }
}

type KeyKind = 'signature' | 'client' | 'broker';

/** Quién da la clave: MDM (de firma o de cliente) o, si se entrega en su bróker, el propio tenant. */
function keyKind(draft: ConnectionDraft): KeyKind {
  if (brokerOf(draft) !== null) return 'broker';
  return usesWebhook(draft) ? 'signature' : 'client';
}

/**
 * Clave de demostración: de firma con la forma de Standard Webhooks (`whsec_`) o de cliente para el token. Nunca se guarda. Con el
 * bróker del tenant no hay ninguna que dar.
 */
function newSecret(draft: ConnectionDraft): string | null {
  const kind = keyKind(draft);
  if (kind === 'broker') return null;
  const random = btoa(String.fromCharCode(...globalThis.crypto.getRandomValues(new Uint8Array(24))));
  return `${kind === 'signature' ? 'whsec' : 'demo'}_${random}`;
}

/** Si cambian las entidades o sus campos, las tablas creadas ya no sirven tal cual; la API en línea no tiene. */
function tablesAfter({ tables, datasets }: DataConnection, next: ConnectionDraft): DataConnection['tables'] {
  if (tables === null || next.consumption === 'api') return null;
  return JSON.stringify(datasets) === JSON.stringify(next.datasets) ? tables : { ...tables, createdAt: null };
}

const newId = (prefix: string): string => `${prefix}_${globalThis.crypto.randomUUID()}`;
const hintOf = (secret: string | null): string => secret?.slice(-4) ?? '';

export interface SavedConnection {
  readonly id: string;
  /** La clave nueva, que solo se conoce aquí; `null` si sigue valiendo la que había o si la credencial es del tenant. */
  readonly secret: string | null;
}

export interface DataConnections {
  readonly book: ConnectionBook;
  /** El borde de demostración, si está encendido en esta máquina: con él, las conexiones se pueden usar de verdad. */
  readonly edge: DemoEdgeStatus | null;
  /** Con el borde encendido, el sistema del tenant vuelve a recibir todo su dataset. */
  readonly resendAll: (id: string) => void;
  readonly create: (draft: ConnectionDraft) => SavedConnection;
  /** Guarda los cambios y vuelve a pedir la prueba. Si cambia el tipo de clave, da una nueva. */
  readonly change: (current: DataConnection, draft: ConnectionDraft) => SavedConnection;
  /** Da una clave nueva. Con webhook la anterior sigue valiendo un tiempo y no hay que probar de nuevo; si no, deja de valer ya. */
  readonly rotate: (current: DataConnection) => SavedConnection;
  /** La clave anterior deja de valer ya, sin esperar (p. ej., si se filtró). */
  readonly retirePreviousKey: (current: DataConnection) => void;
  readonly setPaused: (current: DataConnection, paused: boolean) => void;
  readonly remove: (id: string) => void;
  /** Da por creadas las tablas de la proyección en esa base (simulado). La contraseña no llega hasta aquí. */
  readonly createTables: (current: DataConnection, target: DatabaseTarget) => void;
  /** Registra una respuesta; la de una prueba decide además si la conexión está lista. */
  readonly record: (current: DataConnection, call: Pick<ConnectionCall, 'kind' | 'ok' | 'code' | 'records' | 'milliseconds'>) => void;
  /** Registra cambios enviados por webhook, del más antiguo al más reciente. Si llevan días sin llegar, la conexión se pausa sola. */
  readonly deliver: (current: DataConnection, deliveries: readonly WebhookDelivery[]) => void;
  /** Reenvía cambios que no llegaron (simulado: ahora sí llegan). */
  readonly resend: (current: DataConnection, ids: readonly string[]) => void;
}

/** El libro tras una entrega: la respuesta en el monitoreo y cómo queda la conexión. */
function withDelivery(book: ConnectionBook, id: string, delivery: WebhookDelivery): ConnectionBook {
  const at = delivery.attempts.at(-1)?.at ?? new Date().toISOString();
  // El tiempo es inventado, como el resto del consumo simulado.
  const next = withCall(book, { id: newId('msg'), connectionId: id, at, kind: 'use', ok: wasDelivered(delivery), delivery, records: 1, milliseconds: 80 });
  return { ...next, connections: next.connections.map((item) => (item.id === id ? { ...item, ...healthAfter(item, delivery) } : item)) };
}

/** Conexiones del tenant en el navegador (prototipo): sin API propia y sin otra persona que las vea. */
export function useDataConnections(tenantCode: string): DataConnections {
  const ownGateway = useMdmGateway();
  const gateway = use(DemoEdgeGatewayContext) ?? ownGateway;
  const countryCode = useTenantCountry();
  const [book, setBook] = useState(() => readBook(tenantCode));
  const save = useCallback(
    (update: (current: ConnectionBook) => ConnectionBook) => {
      // Se parte de lo guardado: una prueba termina más tarde y no debe pisar lo que cambió mientras.
      setBook((current) => {
        const next = update(current);
        if (next !== current) writeBook(tenantCode, next);
        return next;
      });
    },
    [tenantCode],
  );
  const newKey = useRef<NewKey | null>(null);
  const announce = (id: string, secret: string | null) => {
    if (secret !== null) newKey.current = { id, secret };
  };
  const { status: edge, resendAll } = useDemoEdge({
    tenantCode,
    gateway,
    countryCode,
    connections: book.connections,
    takeKey: () => {
      const key = newKey.current;
      newKey.current = null;
      return key;
    },
    onCalls: (calls) => save((current) => withRealCalls(current, calls)),
  });
  const patch = (id: string, changes: Partial<DataConnection>) => {
    save((current) => ({ ...current, connections: current.connections.map((item) => (item.id === id ? { ...item, ...changes } : item)) }));
  };

  return {
    book,
    edge,
    resendAll,
    create: (draft) => {
      const secret = newSecret(draft);
      const id = newId('con');
      announce(id, secret);
      const created: DataConnection = { ...normalizedDraft(draft), id, createdAt: new Date().toISOString(), ...HEALTHY, test: 'untested', secretHint: hintOf(secret), previousKey: null, tables: null };
      save((current) => ({ ...current, connections: [...current.connections, created] }));
      return { id, secret };
    },
    change: (current, draft) => {
      const sameKey = keyKind(current) === keyKind(draft);
      const secret = sameKey ? null : newSecret(draft);
      announce(current.id, secret);
      const next = normalizedDraft(draft);
      // Otra dirección es otro receptor: los fallos del anterior no cuentan para pausarla.
      const health: Partial<DeliveryHealth> = next.url === current.url ? {} : { failingSince: null };
      patch(current.id, { ...next, ...health, tables: tablesAfter(current, next), test: 'untested', ...(sameKey ? {} : { secretHint: hintOf(secret), previousKey: null }) });
      return { id: current.id, secret };
    },
    rotate: (current) => {
      const secret = newSecret(current);
      announce(current.id, secret);
      patch(current.id, usesWebhook(current) ? { secretHint: hintOf(secret), previousKey: overlappingKey(current.secretHint, Date.now()) } : { secretHint: hintOf(secret), test: 'untested' });
      return { id: current.id, secret };
    },
    retirePreviousKey: (current) => patch(current.id, { previousKey: null }),
    // Al reanudarla los días de fallos empiezan de cero; si no, se volvería a pausar con el primero.
    setPaused: (current, paused) => patch(current.id, { paused, autoPaused: false, failingSince: null }),
    createTables: (current, target) => patch(current.id, { tables: { target, createdAt: new Date().toISOString() } }),
    remove: (id) => save((current) => withoutConnection(current, id)),
    record: (connection, call) => {
      save((current) => withCall(current, { ...call, id: newId('msg'), connectionId: connection.id, at: new Date().toISOString() }));
      if (call.kind === 'test') patch(connection.id, { test: call.ok ? 'passed' : 'failed' });
    },
    deliver: (connection, deliveries) => save((current) => deliveries.reduce((book, delivery) => withDelivery(book, connection.id, delivery), current)),
    resend: (connection, ids) => {
      save((current) => withResent(current, ids, new Date().toISOString(), 204));
      patch(connection.id, { failingSince: null });
    },
  };
}
