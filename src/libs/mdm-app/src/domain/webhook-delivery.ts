/**
 * La entrega por webhook (PADR-SSM-008 D4 y D5 de satelite_ssm): reintentos durante 24 horas, cambios sin entregar que el tenant
 * reenvía, pausa automática y cambio de clave sin cortes. PROTOTIPO: aquí nada sale a la red; los intentos son simulados.
 */
export interface DeliveryAttempt {
  readonly at: string;
  /** El estado HTTP que devolvió el sistema del tenant; `null` si no respondió. */
  readonly status: number | null;
}

/** Un cambio enviado al sistema del tenant: solo de qué evento es y sus intentos, nunca los datos que llevaba. */
export interface WebhookDelivery {
  readonly event: string;
  /** Del primero al último. */
  readonly attempts: readonly DeliveryAttempt[];
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Cuándo se intenta, contado desde el primer envío: cada vez más espaciado y hasta las 24 horas. En el servidor llevará además una variación al azar. */
export const ATTEMPT_OFFSETS: readonly number[] = [0, MINUTE, 5 * MINUTE, 30 * MINUTE, 2 * HOUR, 6 * HOUR, 12 * HOUR, DAY];
/** Cuánto se espera una respuesta antes de dar el intento por fallido (D-063 de satelite_ssm). */
export const RESPONSE_TIMEOUT_SECONDS = 15;
/** Tras estos días sin entregar nada, la conexión se pausa sola. */
export const FAILING_DAYS = 5;
/** Lo que sigue valiendo la clave anterior al cambiarla. (D-063 de satelite_ssm). */
export const KEY_OVERLAP_HOURS = 24;

const isDelivered = (status: number | null): boolean => status !== null && status >= 200 && status < 300;

/** Se reintenta si no respondió, si está saturado o si falló por dentro; un rechazo (otro 4xx) se repetiría igual. */
export function isRetryable(status: number | null): boolean {
  return status === null || status === 408 || status === 429 || status >= 500;
}

export function wasDelivered({ attempts }: WebhookDelivery): boolean {
  return isDelivered(attempts.at(-1)?.status ?? null);
}

/** El sistema del tenant rechazó el cambio, así que no se siguió intentando. */
export function wasRejected({ attempts }: WebhookDelivery): boolean {
  const status = attempts.at(-1)?.status ?? null;
  return !isDelivered(status) && !isRetryable(status);
}

/** Lo que se puede simular en el prototipo. */
export const OUTCOMES = ['delivered', 'recovered', 'exhausted', 'rejected', 'disabled'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Los intentos de una entrega que termina en `end`: se corta en el primer 2xx, en un rechazo o al agotar las 24 horas. */
function attemptsOf(statusAt: (attempt: number) => number | null, end: number): readonly DeliveryAttempt[] {
  const statuses = ATTEMPT_OFFSETS.map((_, index) => statusAt(index));
  const last = statuses.findIndex((status) => !isRetryable(status));
  const made = last === -1 ? statuses : statuses.slice(0, last + 1);
  const start = end - (ATTEMPT_OFFSETS[made.length - 1] ?? 0);
  return made.map((status, index) => ({ at: new Date(start + (ATTEMPT_OFFSETS[index] ?? 0)).toISOString(), status }));
}

/** Las entregas de cada simulación, de la más antigua a la más reciente, ya terminadas en `now`. */
export function simulatedDeliveries(outcome: Outcome, event: string, now: number): readonly WebhookDelivery[] {
  const of = (statusAt: (attempt: number) => number | null, end = now): WebhookDelivery => ({ event, attempts: attemptsOf(statusAt, end) });
  switch (outcome) {
    case 'delivered':
      return [of(() => 204)];
    case 'recovered':
      return [of((attempt) => [503, null, 204][attempt] ?? null)];
    case 'exhausted':
      return [of(() => 503)];
    case 'rejected':
      return [of(() => 400)];
    case 'disabled':
      return Array.from({ length: FAILING_DAYS }, (_, index) => of(() => null, now - (FAILING_DAYS - 1 - index) * DAY));
  }
}

/** Lo que cambia en la conexión según le va con las entregas. */
export interface DeliveryHealth {
  readonly paused: boolean;
  /** La pausó MDM porque el sistema del tenant llevaba días sin recibir nada. */
  readonly autoPaused: boolean;
  /** Desde cuándo falla sin una sola entrega correcta; `null` si la última fue bien. */
  readonly failingSince: string | null;
}

export const HEALTHY: DeliveryHealth = { paused: false, autoPaused: false, failingSince: null };

export function healthAfter({ paused, autoPaused, failingSince }: DeliveryHealth, delivery: WebhookDelivery): DeliveryHealth {
  if (wasDelivered(delivery)) return { paused, autoPaused, failingSince: null };
  // Los instantes van todos en el mismo formato UTC: su orden como texto es el del tiempo.
  const instants = [...(failingSince === null ? [] : [failingSince]), ...delivery.attempts.map(({ at }) => at)].sort();
  const since = instants[0] ?? null;
  const failing = since === null ? 0 : Date.parse(instants.at(-1) ?? since) - Date.parse(since);
  if (paused || failing < FAILING_DAYS * DAY) return { paused, autoPaused, failingSince: since };
  return { paused: true, autoPaused: true, failingSince: since };
}

/** La clave de firma anterior, que sigue valiendo un tiempo para cambiarla en el sistema del tenant sin perder cambios. */
export interface PreviousKey {
  readonly hint: string;
  readonly validUntil: string;
}

export function overlappingKey(hint: string, now: number): PreviousKey {
  return { hint, validUntil: new Date(now + KEY_OVERLAP_HOURS * HOUR).toISOString() };
}

/** La clave anterior mientras vale: hasta entonces MDM firma cada cambio con las dos. */
export function activeKey(key: PreviousKey | null, now: number): PreviousKey | null {
  return key !== null && Date.parse(key.validUntil) > now ? key : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isInstant = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));

export function isPreviousKey(value: unknown): value is PreviousKey {
  return isRecord(value) && typeof value.hint === 'string' && isInstant(value.validUntil);
}

const isAttempt = (value: unknown): boolean => isRecord(value) && isInstant(value.at) && (value.status === null || typeof value.status === 'number');

export function isDelivery(value: unknown): value is WebhookDelivery {
  return isRecord(value) && typeof value.event === 'string' && Array.isArray(value.attempts) && value.attempts.length > 0 && value.attempts.every(isAttempt);
}

/** Lo guardado por el prototipo antes de tener entregas no trae estos datos. */
export function savedHealth(value: Record<string, unknown>): Omit<DeliveryHealth, 'paused'> {
  return { autoPaused: value.paused === true && value.autoPaused === true, failingSince: isInstant(value.failingSince) ? value.failingSince : null };
}
