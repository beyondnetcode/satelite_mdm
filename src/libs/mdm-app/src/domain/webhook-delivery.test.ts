import { describe, expect, it } from 'vitest';
import { ATTEMPT_OFFSETS, HEALTHY, OUTCOMES, activeKey, healthAfter, isDelivery, isRetryable, overlappingKey, savedHealth, simulatedDeliveries, wasDelivered, wasRejected, type DeliveryHealth, type Outcome } from './webhook-delivery.ts';

const NOW = Date.parse('2026-12-23T12:00:00.000Z');
const DAY = 86_400_000;
const deliveries = (outcome: Outcome, now = NOW) => simulatedDeliveries(outcome, 'mdm.site.state', now);
const statuses = (outcome: Outcome) => deliveries(outcome).map(({ attempts }) => attempts.map(({ status }) => status));
const after = (outcome: Outcome, health: DeliveryHealth = HEALTHY, now = NOW) => deliveries(outcome, now).reduce(healthAfter, health);

describe('entrega por webhook (PADR-SSM-008 D4 y D5)', () => {
  it('reintenta sin respuesta, saturación y fallos internos; un rechazo no', () => {
    for (const status of [null, 408, 429, 500, 503]) expect(isRetryable(status), String(status)).toBe(true);
    for (const status of [200, 204, 400, 401, 404, 410]) expect(isRetryable(status), String(status)).toBe(false);
  });

  it('los intentos se espacian cada vez más y terminan a las 24 horas', () => {
    const gaps = ATTEMPT_OFFSETS.slice(1).map((offset, index) => offset - (ATTEMPT_OFFSETS[index] ?? 0));
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    expect(ATTEMPT_OFFSETS.at(-1)).toBe(DAY);
    const [exhausted] = deliveries('exhausted');
    expect(exhausted?.attempts.at(0)?.at).toBe('2026-12-22T12:00:00.000Z');
    expect(exhausted?.attempts.at(-1)?.at).toBe('2026-12-23T12:00:00.000Z');
  });

  it('se deja de intentar al llegar, al ser rechazado o al agotar los intentos', () => {
    expect(statuses('delivered')).toEqual([[204]]);
    expect(statuses('recovered')).toEqual([[503, null, 204]]);
    expect(statuses('rejected')).toEqual([[400]]);
    expect(statuses('exhausted')).toEqual([ATTEMPT_OFFSETS.map(() => 503)]);
    expect(deliveries('recovered').every(wasDelivered)).toBe(true);
    expect(deliveries('rejected').every(wasRejected)).toBe(true);
    expect(deliveries('exhausted').some(wasRejected)).toBe(false);
  });

  it('se pausa sola a los 5 días sin entregar nada, no antes; una entrega correcta empieza la cuenta de nuevo', () => {
    expect(after('exhausted')).toEqual({ paused: false, autoPaused: false, failingSince: '2026-12-22T12:00:00.000Z' });
    expect(after('disabled')).toEqual({ paused: true, autoPaused: true, failingSince: '2026-12-18T12:00:00.000Z' });
    const failing = after('exhausted', HEALTHY, NOW - 3 * DAY);
    expect(after('exhausted', failing)).toMatchObject({ paused: false });
    expect(after('exhausted', failing, NOW + DAY)).toMatchObject({ paused: true, autoPaused: true });
    expect(after('exhausted', after('delivered', failing), NOW + DAY)).toMatchObject({ paused: false });
  });

  it('si ya la había pausado una persona, no pasa a ser una pausa de MDM', () => {
    expect(after('disabled', { ...HEALTHY, paused: true })).toMatchObject({ paused: true, autoPaused: false });
  });

  it('la clave anterior vale 24 horas más', () => {
    const key = overlappingKey('abcd', NOW);
    expect(key).toEqual({ hint: 'abcd', validUntil: '2026-12-24T12:00:00.000Z' });
    expect(activeKey(key, NOW + DAY - 1)).toBe(key);
    expect(activeKey(key, NOW + DAY)).toBeNull();
    expect(activeKey(null, NOW)).toBeNull();
  });

  it('lo guardado que no cumple la forma no pasa por bueno', () => {
    for (const outcome of OUTCOMES) for (const delivery of deliveries(outcome)) expect(isDelivery(delivery)).toBe(true);
    for (const value of [null, {}, { event: 'x', attempts: [] }, { event: 'x', attempts: [{ at: 'ayer', status: 200 }] }]) expect(isDelivery(value)).toBe(false);
    expect(savedHealth({ paused: false, autoPaused: true, failingSince: 'x' })).toEqual({ autoPaused: false, failingSince: null });
  });
});
