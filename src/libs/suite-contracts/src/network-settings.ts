/**
 * Ajustes de red y simulaciones del prototipo (`?simulation=`), leídos una vez al arrancar. Los comparten la
 * suite y los sistemas que monta (SIL): el anfitrión los lee y los entrega en el `SystemContext`. En la dirección van en inglés
 * (ADR-0248 D2); el `?sim=` en español de D-025 lo traduce `host-legacy-routes.ts` de `@suite/shell` antes de leer. Los valores
 * internos (`NetworkMode`, `NotificationsSimulation`) también van en inglés: los usan los simuladores de cada sistema.
 */

/** Modo de red del mock de un sistema: estados de carga, vacío y error sin un servidor real. */
export type NetworkMode = 'normal' | 'empty' | 'error' | 'new' | 'old';

/** `?simulation=notifications-*` (anexo A1 §10.7): una sola simulación de notificaciones a la vez. */
export type NotificationsSimulation = 'empty' | 'error' | 'mark-error' | 'new' | 'reset';

/** Simulaciones propias de la suite (anexo A1 §7.5); el resto (`slow`, `empty`, `error`) es de red. */
export interface SuiteSimulation {
  /** `?simulation=ums-down`: el inicio de sesión responde que UMS no contesta. */
  readonly umsDown: boolean;
  /** `?simulation=maintenance`: la tarjeta de SIL pasa a «En mantenimiento». */
  readonly maintenance: boolean;
  /** `?simulation=expires`: la sesión vence a los 20 s. */
  readonly expires: boolean;
  /** `?simulation=notifications-empty|-error|-mark-error|-new|-reset` (anexo A1 §10.7). Sin simulación, ausente. */
  readonly notifications?: NotificationsSimulation;
}

export interface NetworkSettings {
  readonly latencyMs: number;
  readonly mode: NetworkMode;
  readonly suite: SuiteSimulation;
}

/** Parámetro de consulta de las simulaciones del prototipo (antes `sim`). */
export const SIMULATION_PARAM = 'simulation';

export const NO_SUITE_SIMULATION: SuiteSimulation = { umsDown: false, maintenance: false, expires: false };
const NORMAL: NetworkSettings = { latencyMs: 250, mode: 'normal', suite: NO_SUITE_SIMULATION };

/** Desde esta latencia el mock de la suite también alarga el inicio de sesión (`?simulation=slow`). */
export const SLOW_LATENCY_MS = 2500;

/**
 * `?simulation=slow|error|empty|new|old|ums-down|maintenance|expires|notifications-*` permite ver los estados de carga, error,
 * vacío y los de la suite sin un servidor real. Se lee una vez al arrancar y solo admite valores
 * de una lista cerrada.
 */
export function readNetworkSettings(search: string): NetworkSettings {
  const value = new URLSearchParams(search).get(SIMULATION_PARAM);
  switch (value) {
    case 'slow':
      return { ...NORMAL, latencyMs: SLOW_LATENCY_MS };
    case 'error':
      return { ...NORMAL, latencyMs: 300, mode: 'error' };
    case 'empty':
      return { ...NORMAL, mode: 'empty' };
    case 'new':
      return { ...NORMAL, mode: 'new' };
    case 'old':
      return { ...NORMAL, mode: 'old' };
    default:
      return { ...NORMAL, suite: suiteSimulation(value) };
  }
}

/** Simulaciones de la suite y de sus notificaciones: lista cerrada; lo desconocido no simula nada. */
function suiteSimulation(value: string | null): SuiteSimulation {
  switch (value) {
    case 'ums-down':
      return { ...NO_SUITE_SIMULATION, umsDown: true };
    case 'maintenance':
      return { ...NO_SUITE_SIMULATION, maintenance: true };
    case 'expires':
      return { ...NO_SUITE_SIMULATION, expires: true };
    case 'notifications-empty':
      return { ...NO_SUITE_SIMULATION, notifications: 'empty' };
    case 'notifications-error':
      return { ...NO_SUITE_SIMULATION, notifications: 'error' };
    case 'notifications-mark-error':
      return { ...NO_SUITE_SIMULATION, notifications: 'mark-error' };
    case 'notifications-new':
      return { ...NO_SUITE_SIMULATION, notifications: 'new' };
    case 'notifications-reset':
      return { ...NO_SUITE_SIMULATION, notifications: 'reset' };
    default:
      return NO_SUITE_SIMULATION;
  }
}
