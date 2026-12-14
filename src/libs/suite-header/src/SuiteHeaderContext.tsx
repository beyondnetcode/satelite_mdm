import type {
  MarkAllReadOutcome,
  MarkReadOutcome,
  Notification,
  NotificationFilter,
  NotificationPage,
  SuiteProfile,
  SuiteSession,
  SuiteUser,
  SwitchOutcome,
  SystemCode,
  SystemDescriptor,
} from '@suite/contracts';
import type { QueryClient } from '@tanstack/react-query';
import { createContext, use } from 'react';

/**
 * Notificaciones de la cabecera (anexo A1 §10), tal como las entrega el anfitrión: la cuenta de la campana,
 * las recientes del último sondeo y las operaciones sobre el perfil vigente de la sesión. El anfitrión hace
 * el sondeo y tiene la única región en vivo; la cabecera pinta la campana, la hoja y la lista.
 */
export interface HeaderNotifications {
  /** Caché de servidor de las notificaciones: la de la suite, no la de un sistema montado. */
  readonly queryClient: QueryClient;
  /** Prefijo de las claves de consulta: cambia con la sesión y con el perfil vigente. */
  readonly queryRoot: readonly string[];
  /** Perfil del que son las notificaciones; `null` si la sesión no concede el sistema que las produce. */
  readonly profile: SuiteProfile | null;
  /** Cuenta de no leídas, o `null` si aún no se conoce (la campana conserva la última conocida si falla). */
  readonly unreadCount: number | null;
  /** Las más recientes según el último sondeo: para ofrecer «Mostrar {n} nuevas» sin mover la lista abierta. */
  readonly recent: readonly Notification[];
  /** `options.background`: un refresco de la lista ya cargada (reabrirla), que no cuenta como actividad (RS-21; F-37). */
  readonly list: (filter: NotificationFilter, options?: { readonly background?: boolean }) => Promise<NotificationPage>;
  readonly markRead: (id: string) => Promise<MarkReadOutcome>;
  readonly markAllRead: () => Promise<MarkAllReadOutcome>;
  /** Anuncia en la región en vivo del anfitrión (WCAG 4.1.3). */
  readonly announce: (text: string) => void;
}

/**
 * La sesión que pinta el bloque «Tu sesión» del menú de cuenta (UX-SIL-001-A2 §3.2): la sesión de la suite (sin
 * credenciales), los sistemas que registra el anfitrión (para nombrar roles y ordenar) y las dos acciones que ofrece.
 * Lo mostrado no autoriza nada: el gateway decide cada cambio (ADR-0165 P-SEC-01).
 */
export interface HeaderSession {
  readonly session: SuiteSession;
  readonly systems: readonly SystemDescriptor[];
  /** Cambia el perfil vigente de UN sistema (`POST /api/auth/switch-profile`, ADR-0287 D5). */
  readonly chooseProfile: (system: SystemCode, profileId: string) => Promise<SwitchOutcome>;
  /** Lleva al control de la sede de trabajo de S-02 (D-030). */
  readonly openSiteChooser: () => void;
  /**
   * Lleva a «Cambiar contraseña» (`/account/password`). Opcional y aditivo: sin ella el menú de cuenta no ofrece la entrada
   * (un anfitrión anterior no la implementa).
   */
  readonly openChangePassword?: (() => void) | undefined;
}

/**
 * Lo que la cabecera común necesita del anfitrión (ADR-0245): la persona de la sesión, cerrar sesión y las
 * notificaciones. Lo implementa la suite; un sistema montado solo lo consume a través de la cabecera.
 */
export interface SuiteHeader {
  readonly user: SuiteUser;
  readonly signOut: () => void;
  readonly notifications: HeaderNotifications;
  /**
   * «Tu sesión» (WP-18, opcional y aditivo): sin ella, el menú de cuenta muestra solo lo que pasa el sistema montado, como
   * antes. `@suite/header` es `singleton`: en la composición la implementa siempre la cabecera del anfitrión.
   */
  readonly session?: HeaderSession;
}

export const SuiteHeaderContext = createContext<SuiteHeader | null>(null);

export function useSuiteHeader(): SuiteHeader {
  const header = use(SuiteHeaderContext);
  if (header === null) throw new Error('useSuiteHeader requiere un SuiteHeaderContext con sesión');
  return header;
}

export function useHeaderNotifications(): HeaderNotifications {
  return useSuiteHeader().notifications;
}
