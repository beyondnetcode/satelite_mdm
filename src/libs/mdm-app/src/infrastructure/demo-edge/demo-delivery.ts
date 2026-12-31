import { brokerDestinations, brokerOf, isLoopbackUrl, statusOf, usesWebhook, type ConnectionCall, type DataConnection } from '../../domain/data-connection.ts';
import { destinationOf } from '../../domain/broker-target.ts';
import { RESPONSE_TIMEOUT_SECONDS, type DeliveryAttempt } from '../../domain/webhook-delivery.ts';
import { entityEvent } from '../../domain/connection-catalog.ts';
import { messageOf, type Change, type ChangeLog } from './change-log.ts';

/** Un mensaje para el Kafka del tenant. */
export interface BrokerMessage {
  readonly topic: string;
  readonly key: string;
  readonly value: string;
}
export type SendToKafka = (servers: string, messages: readonly BrokerMessage[]) => Promise<void>;

/** Las claves de firma que valen, la actual primero. Solo están en memoria. */
export type SigningKeys = readonly string[];

/** Lo que hay que entregar de una conexión y hasta dónde llegó. */
export interface Outbox {
  readonly tenantCode: string;
  readonly connection: DataConnection;
  readonly log: ChangeLog;
  readonly delivered: number;
}

export interface DeliveryOptions {
  readonly find: (id: string) => Outbox | undefined;
  readonly keysOf: (id: string) => SigningKeys;
  /** Anota hasta dónde llegó. */
  readonly onDelivered: (id: string, position: number) => void;
  /** Una entrega nueva o, con el mismo `id`, un intento más de una que ya estaba. */
  readonly onCall: (tenantCode: string, call: ConnectionCall) => void;
  readonly sendToKafka: SendToKafka | null;
  readonly now: () => number;
}

/** El diseño reintenta durante 24 horas (D-063); aquí se ve en segundos. */
const RETRY_SECONDS = [5, 10, 20, 40, 60] as const;
const KAFKA_BATCH = 500;

async function signature(key: string, content: string): Promise<string> {
  const bytes = Buffer.from(key.replace('whsec_', ''), 'base64');
  const imported = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `v1,${Buffer.from(await crypto.subtle.sign('HMAC', imported, new TextEncoder().encode(content))).toString('base64')}`;
}

/** Standard Webhooks. Devuelve el estado que respondió el sistema del tenant; `null` si no respondió o la entrega se detuvo antes de salir. */
async function post(url: string, id: string, change: Change, { keys, now, stopped }: { readonly keys: SigningKeys; readonly now: number; readonly stopped: () => boolean }): Promise<number | null> {
  // El borde de demostración nunca saca datos de esta máquina.
  if (!isLoopbackUrl(url)) return null;
  const body = JSON.stringify(messageOf(change));
  const timestamp = String(Math.floor(now / 1000));
  const signatures = await Promise.all(keys.map((key) => signature(key, `${id}.${timestamp}.${body}`)));
  // Pudo detenerse mientras se firmaba.
  if (stopped()) return null;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': signatures.join(' ') },
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(RESPONSE_TIMEOUT_SECONDS * 1000),
    });
    return response.status;
  } catch {
    return null;
  }
}

export interface DemoDelivery {
  /** Hay algo nuevo que entregar, o cambió la conexión: se intenta ya. */
  readonly wake: (id: string) => void;
  /** Deja de entregar y de reintentar. */
  readonly stop: () => void;
}

/** Entrega los cambios de cada conexión, uno detrás de otro: si uno falla, los siguientes esperan para no llegar desordenados. */
export function createDemoDelivery({ find, keysOf, onDelivered, onCall, sendToKafka, now }: DeliveryOptions): DemoDelivery {
  let stopped = false;
  const running = new Set<string>();
  const again = new Set<string>();
  const failures = new Map<string, number>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const attempts = new Map<string, readonly DeliveryAttempt[]>();

  /** Un cambio por webhook. */
  const toWebhook = async ({ tenantCode, connection }: Outbox, change: Change): Promise<boolean> => {
    // El mismo cambio lleva el mismo `webhook-id` en todos sus intentos.
    const id = `msg_${connection.id.slice(4, 12)}_${String(change.position)}`;
    const start = performance.now();
    const status = await post(connection.url, id, change, { keys: keysOf(connection.id), now: now(), stopped: () => stopped });
    const at = new Date(now()).toISOString();
    const made = [...(attempts.get(id) ?? []), { at, status }];
    const ok = status !== null && status >= 200 && status < 300;
    if (ok) attempts.delete(id);
    else attempts.set(id, made);
    onCall(tenantCode, { id, connectionId: connection.id, at, kind: 'use', real: true, ok, delivery: { event: entityEvent(change.entity), attempts: made }, records: 1, milliseconds: Math.round(performance.now() - start) });
    return ok;
  };

  /** Una tanda de cambios al Kafka del tenant. */
  const toKafka = async ({ tenantCode, connection }: Outbox, changes: readonly Change[]): Promise<boolean> => {
    const start = performance.now();
    const messages = changes.map((change) => ({ topic: destinationOf(connection.broker, change.entity), key: change.key, value: JSON.stringify(messageOf(change)) }));
    let ok = false;
    try {
      if (sendToKafka === null) throw new Error('El borde no tiene un Kafka al que entregar');
      await sendToKafka(connection.broker.servers, messages);
      ok = true;
    } catch (error) {
      console.error(`Entrega en ${brokerDestinations(connection).join(', ')}:`, error instanceof Error ? error.message : error);
    }
    onCall(tenantCode, { id: `msg_${crypto.randomUUID()}`, connectionId: connection.id, at: new Date(now()).toISOString(), kind: 'use', real: true, ok, records: ok ? changes.length : 0, milliseconds: Math.round(performance.now() - start) });
    return ok;
  };

  /** Lo siguiente por entregar; `null` si no hay nada o la conexión no entrega. */
  const next = (id: string): { readonly outbox: Outbox; readonly changes: readonly Change[] } | null => {
    const outbox = stopped ? undefined : find(id);
    if (outbox === undefined || statusOf(outbox.connection) !== 'passed') return null;
    const webhook = usesWebhook(outbox.connection);
    if (!webhook && brokerOf(outbox.connection) === null) return null;
    // Sin su clave no se puede firmar: espera a que MDM la vuelva a dar.
    if (webhook && keysOf(id).length === 0) return null;
    const changes = outbox.log.filter(({ position }) => position > outbox.delivered).slice(0, webhook ? 1 : KAFKA_BATCH);
    return changes.length === 0 ? null : { outbox, changes };
  };

  const retryLater = (id: string) => {
    const failed = failures.get(id) ?? 0;
    failures.set(id, failed + 1);
    const seconds = RETRY_SECONDS[Math.min(failed, RETRY_SECONDS.length - 1)] ?? 60;
    timers.set(id, setTimeout(() => void run(id), seconds * 1000));
  };

  /** Entrega todo lo pendiente; `false` si algo falló. */
  const drain = async (id: string): Promise<boolean> => {
    for (let step = next(id); step !== null; step = next(id)) {
      const { outbox, changes } = step;
      const [first] = changes;
      const last = changes.at(-1);
      if (first === undefined || last === undefined) break;
      const ok = usesWebhook(outbox.connection) ? await toWebhook(outbox, first) : await toKafka(outbox, changes);
      if (!ok) return false;
      failures.delete(id);
      onDelivered(id, last.position);
    }
    return true;
  };

  const run = async (id: string): Promise<void> => {
    if (running.has(id)) {
      again.add(id);
      return;
    }
    running.add(id);
    clearTimeout(timers.get(id));
    const done = await drain(id);
    running.delete(id);
    // Cambió algo mientras se entregaba (otra dirección, otra clave): se vuelve a intentar sin esperar.
    if (again.delete(id)) return run(id);
    if (!done && !stopped) retryLater(id);
  };

  return {
    wake: (id) => {
      failures.delete(id);
      void run(id);
    },
    stop: () => {
      stopped = true;
      for (const timer of timers.values()) clearTimeout(timer);
    },
  };
}
