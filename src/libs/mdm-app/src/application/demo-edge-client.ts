import type { MdmGateway } from '@mdm/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usesWebhook, type ConnectionCall, type DataConnection, type EntitySample } from '../domain/data-connection.ts';
import { readDataset } from './connection-samples.ts';

/**
 * El borde de demostración (`scripts/borde-demo.mjs`): si está encendido en esta máquina, un sistema externo puede usar las conexiones de
 * esta pantalla con los datos que muestra MDM. Solo en desarrollo; en las pruebas y en cualquier build no existe, salvo que se diga su
 * dirección.
 */
export function demoEdgeAddress(): string | null {
  const address: unknown = import.meta.env.VITE_MDM_DEMO_EDGE;
  if (typeof address === 'string' && address !== '') return address;
  return import.meta.env.MODE === 'development' ? 'http://127.0.0.1:4340' : null;
}

/** La clave recién dada a una conexión. */
export interface NewKey {
  readonly id: string;
  readonly secret: string;
}

export interface DemoEdgeStatus {
  readonly address: string;
  /** Conexiones cuya clave el borde no conoce: se creó con él apagado, o se reinició y era de firma. */
  readonly withoutKey: readonly string[];
}

const POLL_MILLISECONDS = 3000;

async function fingerprint(secret: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** De una clave de cliente solo viaja la huella. La de firma hace falta entera para firmar: el borde la tiene solo en memoria. */
async function keyFor({ id, secret }: NewKey, connections: readonly DataConnection[]): Promise<object> {
  const signs = connections.some((connection) => connection.id === id && usesWebhook(connection));
  return signs ? { id, secret } : { id, hash: await fingerprint(secret) };
}

/** Todo lo que entrega cada conexión, tal como está ahora en MDM. Lo que no se puede leer se omite: el borde conserva lo que tenía. */
async function recordsOf({ gateway, connections, countryCode }: Pick<Publication, 'gateway' | 'connections' | 'countryCode'>): Promise<Readonly<Record<string, readonly EntitySample[]>>> {
  const read = await Promise.all(
    connections.map(async (connection) => {
      try {
        return [[connection.id, await readDataset(gateway, connection, { countryCode, size: Number.POSITIVE_INFINITY })] as const];
      } catch {
        return [];
      }
    }),
  );
  return Object.fromEntries(read.flat());
}

export interface Publication {
  readonly tenantCode: string;
  readonly gateway: MdmGateway;
  /** El del tenant: de él son los lugares, puertos y naves que se entregan. */
  readonly countryCode: string;
  readonly connections: readonly DataConnection[];
  readonly key: NewKey | null;
}

const send = (url: string, method: string, body: object): Promise<Response> => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

async function publish(address: string, { tenantCode, gateway, countryCode, connections, key }: Publication): Promise<DemoEdgeStatus | null> {
  try {
    // Apagado, no hay por qué leer los datos.
    await fetch(`${address}/health`, { mode: 'no-cors' });
    const body = { tenantCode, connections, key: key === null ? null : await keyFor(key, connections), records: await recordsOf({ gateway, connections, countryCode }) };
    const response = await send(`${address}/demo/connections`, 'PUT', body);
    return { address, withoutKey: ((await response.json()) as Pick<DemoEdgeStatus, 'withoutKey'>).withoutKey };
  } catch {
    return null; // La pantalla sigue siendo el prototipo de siempre.
  }
}

/** Una a una y en orden: una publicación lenta no puede pisar a otra posterior. */
let queue: Promise<unknown> = Promise.resolve();

/** Pone al borde al día con las conexiones del tenant y sus datos. `null` si no está encendido. */
export function publishToDemoEdge(publication: Publication): Promise<DemoEdgeStatus | null> {
  const address = demoEdgeAddress();
  if (address === null) return Promise.resolve(null);
  const result = queue.then(() => publish(address, publication));
  queue = result;
  return result;
}

interface DemoEdgeOptions extends Omit<Publication, 'key'> {
  /** Consume la clave nueva, si la hay: se publica una vez. */
  readonly takeKey: () => NewKey | null;
  /** Lo que consultaron o recibieron los sistemas del tenant, lo más reciente primero. Puede repetirse. */
  readonly onCalls: (calls: readonly ConnectionCall[]) => void;
}

export interface DemoEdge {
  readonly status: DemoEdgeStatus | null;
  /** El sistema del tenant vuelve a recibirlo todo. */
  readonly resendAll: (id: string) => void;
}

/** Mantiene al borde al día con las conexiones de la pantalla y trae lo que hicieron los sistemas del tenant. */
export function useDemoEdge({ tenantCode, gateway, countryCode, connections, takeKey, onCalls }: DemoEdgeOptions): DemoEdge {
  const address = demoEdgeAddress();
  const [status, setStatus] = useState<DemoEdgeStatus | null>(null);
  const latest = useRef({ takeKey, onCalls });
  useEffect(() => {
    latest.current = { takeKey, onCalls };
  });

  useEffect(() => {
    if (address === null) return;
    void publishToDemoEdge({ tenantCode, gateway, countryCode, connections, key: latest.current.takeKey() }).then(setStatus);
  }, [address, tenantCode, gateway, countryCode, connections]);

  const online = status !== null;
  useEffect(() => {
    if (!online || address === null) return;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const response = await fetch(`${address}/demo/calls?tenant=${encodeURIComponent(tenantCode)}`);
          latest.current.onCalls(((await response.json()) as { readonly calls: readonly ConnectionCall[] }).calls);
        } catch {
          setStatus(null);
        }
      })();
    }, POLL_MILLISECONDS);
    return () => clearInterval(timer);
  }, [online, address, tenantCode]);

  const resendAll = useCallback(
    (id: string) => {
      if (address !== null) send(`${address}/demo/resend`, 'POST', { id }).catch(() => setStatus(null));
    },
    [address],
  );
  return { status, resendAll };
}
