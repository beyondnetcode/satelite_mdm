import { useCallback, useState } from 'react';
import type { DatabaseTarget } from '../domain/database-target.ts';
import {
  brokerOf,
  normalizedDraft,
  parseBook,
  usesWebhook,
  withCall,
  withoutConnection,
  type ConnectionBook,
  type ConnectionCall,
  type ConnectionDraft,
  type DataConnection,
} from '../domain/data-connection.ts';

/** Una clave por tenant, como el resto de Studio (D-053): dos tenants nunca comparten conexiones. */
export function connectionsKey(tenantCode: string): string {
  return `studio.v1.${tenantCode}.app.MDM.conexiones`;
}

function readBook(tenantCode: string): ConnectionBook {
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
  readonly create: (draft: ConnectionDraft) => SavedConnection;
  /** Guarda los cambios y vuelve a pedir la prueba. Si cambia el tipo de clave, da una nueva. */
  readonly change: (current: DataConnection, draft: ConnectionDraft) => SavedConnection;
  readonly rotate: (current: DataConnection) => SavedConnection;
  readonly setPaused: (current: DataConnection, paused: boolean) => void;
  readonly remove: (id: string) => void;
  /** Da por creadas las tablas de la proyección en esa base (simulado). La contraseña no llega hasta aquí. */
  readonly createTables: (current: DataConnection, target: DatabaseTarget) => void;
  /** Registra una respuesta; la de una prueba decide además si la conexión está lista. */
  readonly record: (current: DataConnection, call: Pick<ConnectionCall, 'kind' | 'ok' | 'code' | 'records' | 'milliseconds'>) => void;
}

/** Conexiones del tenant en el navegador (prototipo): sin API propia y sin otra persona que las vea. */
export function useDataConnections(tenantCode: string): DataConnections {
  const [book, setBook] = useState(() => readBook(tenantCode));
  const save = useCallback(
    (update: (current: ConnectionBook) => ConnectionBook) => {
      // Se parte de lo guardado: una prueba termina más tarde y no debe pisar lo que cambió mientras.
      setBook((current) => {
        const next = update(current);
        writeBook(tenantCode, next);
        return next;
      });
    },
    [tenantCode],
  );
  const patch = (id: string, changes: Partial<DataConnection>) => {
    save((current) => ({ ...current, connections: current.connections.map((item) => (item.id === id ? { ...item, ...changes } : item)) }));
  };

  return {
    book,
    create: (draft) => {
      const secret = newSecret(draft);
      const id = newId('con');
      const created: DataConnection = { ...normalizedDraft(draft), id, createdAt: new Date().toISOString(), paused: false, test: 'untested', secretHint: hintOf(secret), tables: null };
      save((current) => ({ ...current, connections: [...current.connections, created] }));
      return { id, secret };
    },
    change: (current, draft) => {
      const sameKey = keyKind(current) === keyKind(draft);
      const secret = sameKey ? null : newSecret(draft);
      const next = normalizedDraft(draft);
      patch(current.id, { ...next, tables: tablesAfter(current, next), test: 'untested', ...(sameKey ? {} : { secretHint: hintOf(secret) }) });
      return { id: current.id, secret };
    },
    rotate: (current) => {
      const secret = newSecret(current);
      patch(current.id, { secretHint: hintOf(secret), test: 'untested' });
      return { id: current.id, secret };
    },
    setPaused: (current, paused) => patch(current.id, { paused }),
    createTables: (current, target) => patch(current.id, { tables: { target, createdAt: new Date().toISOString() } }),
    remove: (id) => save((current) => withoutConnection(current, id)),
    record: (connection, call) => {
      save((current) => withCall(current, { ...call, id: newId('msg'), connectionId: connection.id, at: new Date().toISOString() }));
      if (call.kind === 'test') patch(connection.id, { test: call.ok ? 'passed' : 'failed' });
    },
  };
}
