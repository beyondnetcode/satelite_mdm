import { formatCivilDate, formatInstant } from '@suite/ui';
import type { DangerousGoodsOption, FillingIssue, FillingSiteField, FillingZoneField } from '../../../domain/filling-site-form.ts';
import type { FillingSiteReadOnlyReason } from '../../../domain/filling-site-policy.ts';

/**
 * Microcopy de la pestaña «Lugares de llenado» del establecimiento (PROP-MDM-005 §7, D-961; UX-MDM-001 §5.4). Propuesta
 * sin validar con usuarios (SU-MDM-15).
 */
export const FILLING_SITE_TEXTS = {
  detailTabs: (code: string) => `Secciones del establecimiento ${code}`,
  dataTab: 'Datos',
  sitesTab: 'Lugares de llenado',
  toggleSites: (code: string) => `Lugares de llenado de ${code}`,
  heading: (code: string) => `Lugares de llenado de ${code}`,
  intro: 'Puntos del establecimiento donde se llena o afora un contenedor. Heredan la dirección del establecimiento.',
  open: 'Abrir lugar de llenado',
  filter: 'Filtrar lugares de llenado',
  filters: { active: 'Activos', inactive: 'Inactivos', closed: 'Cerrados', all: 'Todos' },
  noneActive: 'Este establecimiento no tiene lugares de llenado activos.',
  noneInactive: 'No hay lugares de llenado inactivos.',
  noneClosed: 'No hay lugares de llenado cerrados.',
  noneAll: 'Este establecimiento aún no tiene lugares de llenado.',
  loadingSubject: 'los lugares de llenado',
  readOnly: {
    establishment_closed: 'El establecimiento está cerrado: sus lugares de llenado se cerraron con él y son de solo lectura.',
    party_closed: 'La organización es de solo lectura: sus lugares de llenado no se pueden cambiar.',
    no_permission: null,
  } satisfies Readonly<Record<FillingSiteReadOnlyReason, string | null>>,
  caption: (code: string, total: number) => `Lugares de llenado de ${code}, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  columns: {
    code: 'Código',
    name: 'Nombre',
    kind: 'Tipo',
    reefer: 'Apto reefer',
    dangerous: 'Carga peligrosa',
    schedule: 'Horario',
    status: 'Estado',
    zones: 'Zonas',
  },
  rowActions: 'Acciones',
  moreActions: (code: string) => `Más acciones del lugar ${code}`,
  /** Título de la hoja de detalles de solo lectura del lugar (el «ver» de quien no lo edita). */
  viewTitle: (code: string) => `Lugar de llenado ${code}`,
  zonesToggle: (count: number) => (count === 1 ? '1 zona' : `${count} zonas`),
  zonesToggleLabel: (count: number, code: string) => `${count === 1 ? '1 zona' : `${count} zonas`} del lugar ${code}: ver detalle y zonas`,
  edit: 'Editar',
  deactivate: 'Desactivar',
  reactivate: 'Reactivar',
  close: 'Cerrar',
  yes: 'Sí',
  no: 'No',
  none: 'Sin dato',
  active: 'Activo',
  inactive: 'Inactivo',
  closedOn: (closedAt: string | null) => (closedAt === null ? 'Cerrado' : `Cerrado el ${formatInstant(closedAt)}`),
  notCurrent: 'Fuera de vigencia',
  reeferTag: 'Reefer',
  dangerousTag: 'Carga peligrosa',
  acceptedDangerousGoods: 'IMO admitidos',
  anyDangerousGoods: 'Cualquier IMO',
  inactiveDangerousGoods: 'inactivo',
  detail: (code: string) => `Detalle del lugar ${code}`,
  validity: 'Vigencia',
  validityText: (from: string, to: string | null) => (to === null ? `Desde ${formatCivilDate(from)}` : `Del ${formatCivilDate(from)} al ${formatCivilDate(to)}`),
  capacity: 'Contenedores a la vez',
  location: 'Ubicación',
  noLocation: 'Sin coordenadas',
  locationText: (latitude: number, longitude: number, radius: number | null) =>
    `${String(latitude)}, ${String(longitude)}${radius === null ? '' : ` · geocerca de ${String(radius)} m`}`,
  accessReference: 'Cómo se entra',
  observations: 'Observaciones',
  closedBy: 'Cerrado por',
  address: 'Dirección',
  addressInherited: 'La del establecimiento',
  deactivatedOk: (code: string) => `Lugar ${code} desactivado.`,
  reactivatedOk: (code: string) => `Lugar ${code} reactivado.`,
  zones: {
    heading: (code: string) => `Zonas de llenado de ${code}`,
    add: 'Añadir zona',
    none: 'Este lugar aún no tiene zonas de llenado.',
    caption: (code: string, total: number) => `Zonas de llenado de ${code}, ${total} ${total === 1 ? 'zona' : 'zonas'}`,
    columns: { code: 'Código', name: 'Nombre', capacity: 'Capacidad', status: 'Estado' },
    moreActions: (code: string) => `Más acciones de la zona ${code}`,
    /** Título de la hoja de detalles de solo lectura de la zona. */
    viewTitle: (code: string) => `Zona de llenado ${code}`,
    site: 'Lugar',
    closedSite: 'El lugar está cerrado: sus zonas son de solo lectura.',
    deactivatedOk: (code: string) => `Zona ${code} desactivada.`,
    reactivatedOk: (code: string) => `Zona ${code} reactivada.`,
    capacityText: (value: number | null) => (value === null ? 'Sin límite declarado' : String(value)),
  },
} as const;

/** Textos de los diálogos de lugar y de zona (UX-MDM-001 §5.6 y §6.2). */
export const FILLING_SITE_DIALOG_TEXTS = {
  openTitle: 'Abrir lugar de llenado',
  editTitle: (code: string) => `Editar el lugar ${code}`,
  openSubmit: 'Abrir',
  save: 'Guardar',
  establishment: (code: string, name: string) => `En el establecimiento ${code} · ${name}. El lugar hereda su dirección.`,
  code: 'Código',
  codeHelp: 'Único en la organización; no se cambia ni se reutiliza. Por ejemplo, PACKING-1.',
  codePreview: (code: string) => `Se guardará como ${code}.`,
  codeFixed: 'El código no se cambia.',
  name: 'Nombre',
  nameHelp: 'Cómo lo reconoce el conductor y el cliente. Por ejemplo, Packing 1.',
  kind: 'Tipo de lugar',
  kindHelp: 'Del catálogo de tipos de lugar de llenado (los valores son propuesta hasta que negocio los valide).',
  inactiveKind: 'Este tipo está desactivado: se conserva en el lugar, pero no se elige en lugares nuevos.',
  conditionsGroup: 'Condiciones del lugar',
  acceptsReefer: 'Apto para contenedor reefer',
  acceptsReeferHelp: 'Tiene tomas para contenedor refrigerado.',
  acceptsDangerousGoods: 'Admite carga peligrosa (IMO)',
  acceptedDangerousGoods: 'IMO admitidos (opcional)',
  acceptedDangerousGoodsHelp: 'Déjalo vacío si admite cualquier IMO.',
  acceptedDangerousGoodsEmpty: 'Cualquier IMO',
  acceptedDangerousGoodsUnavailable: 'Conserva un IMO inactivo: sigue en el lugar, pero ya no se ofrece en lugares nuevos.',
  dangerousGoodsOption: ({ code, name, classCode, className, unavailable }: DangerousGoodsOption) =>
    `${code} · ${name} (categoría ${classCode} · ${className})${unavailable ? ' — inactivo' : ''}`,
  loadingDangerousGoods: 'el catálogo de clases IMO',
  capacity: 'Contenedores a la vez (opcional)',
  capacityHelp: 'Cuántos se pueden llenar al mismo tiempo, de 1 a 99.',
  scheduleNotes: 'Horario de atención (opcional)',
  scheduleNotesHelp: 'En texto libre. Por ejemplo, L-S 06:00-18:00.',
  accessReference: 'Cómo se entra (opcional)',
  accessReferenceHelp: 'Por ejemplo, Puerta 2, por la Panamericana Sur km 302.',
  locationGroup: 'Ubicación (opcional)',
  locationHelp: 'Coordenadas WGS 84 en grados decimales, con hasta seis decimales. Latitud y longitud van juntas.',
  latitude: 'Latitud',
  latitudeHelp: 'De -90 a 90. Por ejemplo, -14.067800.',
  longitude: 'Longitud',
  longitudeHelp: 'De -180 a 180. Por ejemplo, -75.728600.',
  geofence: 'Radio de la geocerca, en metros (opcional)',
  geofenceHelp: 'De 10 a 5000. Solo con latitud y longitud.',
  validFrom: 'Vigente desde',
  validFromHelp: 'Vacío: desde hoy.',
  validTo: 'Vigente hasta (opcional)',
  validToHelp: 'Vacío: sin fecha de fin.',
  observations: 'Observaciones (opcional)',
  opened: (code: string) => `Lugar ${code} abierto.`,
  saved: 'Cambios guardados.',
  loadingKinds: 'los tipos de lugar de llenado',
  closeTitle: (code: string) => `¿Cerrar el lugar ${code}?`,
  closeBody: 'El cierre es definitivo: el lugar no se puede reabrir y su código no se reutiliza. Sus zonas quedan desactivadas.',
  closeZones: (count: number) => (count === 1 ? 'Tiene 1 zona activa, que quedará desactivada.' : `Tiene ${count} zonas activas, que quedarán desactivadas.`),
  closeConfirm: 'Cerrar lugar',
  closed: (code: string) => `Lugar ${code} cerrado.`,
  zone: {
    addTitle: (siteCode: string) => `Añadir zona al lugar ${siteCode}`,
    editTitle: (code: string) => `Editar la zona ${code}`,
    addSubmit: 'Añadir',
    code: 'Código',
    codeHelp: 'Único en el lugar; no se cambia ni se reutiliza. Por ejemplo, A.',
    name: 'Nombre',
    nameHelp: 'Por ejemplo, Andén A.',
    capacity: 'Contenedores a la vez (opcional)',
    capacityHelp: (siteMax: number | null) => (siteMax === null ? 'De 1 a 99.' : `De 1 a ${String(siteMax)}: no supera la del lugar.`),
    observations: 'Observaciones (opcional)',
    added: (code: string) => `Zona ${code} añadida.`,
  },
} as const;

const SITE_MESSAGES: Readonly<Record<FillingSiteField, Partial<Record<FillingIssue['kind'], string>>>> = {
  code: { required: 'Escribe el código del lugar.', too_long: 'El código admite hasta 100 caracteres.', taken: 'Ya hay un lugar con este código en la organización, aunque esté cerrado.' },
  name: { required: 'Escribe el nombre del lugar.', too_long: 'El nombre admite hasta 200 caracteres.' },
  kindCode: { required: 'Elige el tipo de lugar.' },
  // Los IMO admitidos solo tienen errores del servidor (`422` de §5.10), que pinta `problem-text`.
  acceptedDangerousGoodsCodes: {},
  maxSimultaneousContainers: { number_format: 'Escribe un número entero.', out_of_range: 'Escribe un número de 1 a 99.' },
  scheduleNotes: { too_long: 'El horario admite hasta 500 caracteres.' },
  accessReference: { too_long: 'La referencia de acceso admite hasta 300 caracteres.' },
  latitude: {
    number_format: 'Escribe la latitud en grados decimales, por ejemplo -14.0678.',
    out_of_range: 'La latitud va de -90 a 90.',
    precision: 'La latitud admite hasta seis decimales.',
    pair_required: 'Escribe también la latitud: va junto con la longitud.',
  },
  longitude: {
    number_format: 'Escribe la longitud en grados decimales, por ejemplo -75.7286.',
    out_of_range: 'La longitud va de -180 a 180.',
    precision: 'La longitud admite hasta seis decimales.',
    pair_required: 'Escribe también la longitud: va junto con la latitud.',
  },
  geofenceRadiusMeters: {
    number_format: 'Escribe el radio en metros, un número entero.',
    out_of_range: 'El radio va de 10 a 5000 metros.',
    radius_without_point: 'El radio necesita latitud y longitud. Escríbelas o deja el radio vacío.',
  },
  validFrom: { date_invalid: 'Escribe una fecha válida.' },
  validTo: { date_invalid: 'Escribe una fecha válida.' },
  observations: { too_long: 'Las observaciones admiten hasta 1000 caracteres.' },
};

/** Texto del problema de un campo del lugar; los que necesitan datos se arman aquí. */
export function fillingSiteFieldMessage(field: FillingSiteField, issue: FillingIssue): string {
  if (issue.kind === 'before') return `La fecha de fin no puede ser anterior al ${formatCivilDate(issue.from)}.`;
  if (issue.kind === 'below_zones') return `Una zona activa admite ${String(issue.zoneMax)} a la vez: el lugar no puede declarar menos.`;
  return SITE_MESSAGES[field][issue.kind] ?? 'Revisa este campo.';
}

const ZONE_MESSAGES: Readonly<Record<FillingZoneField, Partial<Record<FillingIssue['kind'], string>>>> = {
  code: { required: 'Escribe el código de la zona.', too_long: 'El código admite hasta 50 caracteres.', taken: 'Ya hay una zona con este código en el lugar, aunque esté inactiva.' },
  name: { required: 'Escribe el nombre de la zona.', too_long: 'El nombre admite hasta 200 caracteres.' },
  maxSimultaneousContainers: { number_format: 'Escribe un número entero.', out_of_range: 'Escribe un número de 1 a 99.' },
  observations: { too_long: 'Las observaciones admiten hasta 1000 caracteres.' },
};

export function fillingZoneFieldMessage(field: FillingZoneField, issue: FillingIssue): string {
  if (issue.kind === 'exceeds_site') return `El lugar admite ${String(issue.siteMax)} a la vez: la zona no puede superarlo.`;
  return ZONE_MESSAGES[field][issue.kind] ?? 'Revisa este campo.';
}
