import type { NotificationSeverity, NotificationType } from '@suite/contracts';
import { localized, pick, type IconName } from '@suite/ui';

/** Textos exactos del anexo A1 §10 (campana, hoja, pantalla completa, estados y región en vivo). */
export const NOTIFICATION_TEXTS = localized({
  es: {
    title: 'Notificaciones',
    markAllRead: 'Marcar todas como leídas',
    viewAll: 'Ver todas las notificaciones',
    loadPrevious: 'Cargar anteriores',
    footer: 'Se muestran las notificaciones de los últimos 90 días.',
    unread: 'No leída.',
    markRead: 'Marcar como leída',
    unreadFilter: 'No leídas',
    typeFilter: 'Tipo',
    clearFilters: 'Quitar filtros',
    showAllRead: 'Ver todas',
    loading: 'Cargando tus notificaciones',
    empty: { title: 'No tienes notificaciones.', supportText: 'Aquí aparecerán los avisos de SIL cuando lleguen.' },
    noUnread: 'No tienes notificaciones sin leer.',
    noMatches: 'Ninguna notificación coincide con los filtros.',
    error: 'No pudimos cargar tus notificaciones. Revisa tu conexión e inténtalo de nuevo.',
    markReadError: 'No se pudo marcar como leída. Inténtalo de nuevo.',
    markAllReadError: 'No se pudieron marcar las notificaciones. Inténtalo de nuevo.',
    back: 'Volver',
    more: 'Más',
  },
  en: {
    title: 'Notifications',
    markAllRead: 'Mark all as read',
    viewAll: 'View all notifications',
    loadPrevious: 'Load earlier',
    footer: 'Notifications from the last 90 days are shown.',
    unread: 'Unread.',
    markRead: 'Mark as read',
    unreadFilter: 'Unread',
    typeFilter: 'Type',
    clearFilters: 'Clear filters',
    showAllRead: 'View all',
    loading: 'Loading your notifications',
    empty: { title: 'You have no notifications.', supportText: 'SIL alerts will appear here when they arrive.' },
    noUnread: 'You have no unread notifications.',
    noMatches: 'No notifications match the filters.',
    error: 'We could not load your notifications. Check your connection and try again.',
    markReadError: 'It could not be marked as read. Try again.',
    markAllReadError: 'The notifications could not be marked. Try again.',
    back: 'Back',
    more: 'More',
  },
});

export function bellName(unreadCount: number | null): string {
  if (unreadCount === null) return pick({ es: 'Notificaciones', en: 'Notifications' });
  if (unreadCount === 0) return pick({ es: 'Notificaciones, ninguna sin leer', en: 'Notifications, none unread' });
  return pick({ es: `Notificaciones, ${unreadCount} sin leer`, en: `Notifications, ${unreadCount} unread` });
}

/** «{n} sin leer» del subtítulo de la hoja y de la pantalla. */
export function unreadText(unreadCount: number): string {
  return pick({ es: `${unreadCount} sin leer`, en: `${unreadCount} unread` });
}

/** Texto de «Marcar todas»: singular y plural (snackbar anunciada). */
export function markedText(markedCount: number): string {
  return pick({
    es: markedCount === 1 ? 'Marcaste 1 notificación como leída.' : `Marcaste ${markedCount} notificaciones como leídas.`,
    en: markedCount === 1 ? 'You marked 1 notification as read.' : `You marked ${markedCount} notifications as read.`,
  });
}

export function oneMarkedText(unreadCount: number): string {
  return pick({ es: `Notificación marcada como leída. Quedan ${unreadCount} sin leer.`, en: `Notification marked as read. ${unreadCount} unread left.` });
}

export function arrivalText(titles: readonly string[]): string {
  return pick({
    es: titles.length === 1 ? `Tienes una notificación nueva: ${titles[0] ?? ''}.` : `Tienes ${titles.length} notificaciones nuevas.`,
    en: titles.length === 1 ? `You have a new notification: ${titles[0] ?? ''}.` : `You have ${titles.length} new notifications.`,
  });
}

export function showNewText(n: number): string {
  return pick({ es: `Mostrar ${n} ${n === 1 ? 'nueva' : 'nuevas'}`, en: `Show ${n} new` });
}

export function loadedText(n: number): string {
  return pick({ es: `Se cargaron ${n} notificaciones más`, en: `${n} more notifications loaded` });
}

/** Etiquetas del filtro «Tipo» (los nombres cortos de los seis tipos del §10.4). */
export const TYPE_LABEL: Readonly<Record<NotificationType, string>> = localized({
  es: {
    OBSERVACION_REGISTRADA: 'Solicitud observada',
    CREDITO_ROJO: 'Crédito en Rojo',
    CREDITO_VERDE: 'Crédito habilitado',
    ORDEN_VERSION_NUEVA: 'Nueva versión de la orden',
    ORDEN_EMITIDA: 'Orden emitida',
    ENTREGA_FALLIDA: 'Entrega fallida',
  },
  en: {
    OBSERVACION_REGISTRADA: 'Request flagged',
    CREDITO_ROJO: 'Credit on hold',
    CREDITO_VERDE: 'Credit enabled',
    ORDEN_VERSION_NUEVA: 'New order version',
    ORDEN_EMITIDA: 'Order issued',
    ENTREGA_FALLIDA: 'Delivery failed',
  },
});

/** Par de roles e icono de cada gravedad: el icono nunca es el único indicio, el título lo dice con palabras. */
export const SEVERITY_STYLE: Readonly<Record<NotificationSeverity, { readonly classes: string; readonly icon: IconName }>> = {
  ATENCION: { classes: 'bg-warning-container text-on-warning-container', icon: 'warning' },
  ERROR: { classes: 'bg-error-container text-on-error-container', icon: 'error' },
  EXITO: { classes: 'bg-success-container text-on-success-container', icon: 'check' },
  INFO: { classes: 'bg-primary-container text-on-primary-container', icon: 'info' },
};
