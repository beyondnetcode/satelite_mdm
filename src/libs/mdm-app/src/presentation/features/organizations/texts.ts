import type { IdentifierField } from '../../../domain/organization-search.ts';

const FIELD_NAME: Readonly<Record<IdentifierField, string>> = {
  countryCode: 'país',
  schemeCode: 'esquema',
  value: 'valor',
};

/** Microcopy de P-MDM-01 (UX-MDM-001 §5.3, §6.3 y §6.4). Propuesta sin validar con usuarios (SU-MDM-15). */
export const ORGANIZATIONS_TEXTS = {
  title: 'Organizaciones',
  searchLabel: 'Buscar por código, razón social, nombre o identificador',
  textSuggestion: (text: string) => `Buscar «${text}» en código, razón social y nombre`,
  identifierSuggestion: (scheme: string, value: string) => `Buscar ${scheme} ${value}`,
  identifierChip: (scheme: string, value: string) => `${scheme} ${value}`,
  removeIdentifier: (scheme: string, value: string) => `Quitar ${scheme} ${value}`,
  searchOptions: 'Opciones de búsqueda',
  searchOptionsApplied: (applied: number) => (applied === 0 ? 'Opciones de búsqueda' : `Opciones de búsqueda, ${applied} ${applied === 1 ? 'aplicado' : 'aplicados'}`),
  containsLabel: 'Contiene',
  reset: 'Restablecer',
  identifierToggle: 'Buscar por identificador',
  identifierLegend: 'Buscar por identificador',
  identifierSubmit: 'Buscar',
  country: 'País',
  /** 0.13.0 (G-764): el país de la organización, por su identificador principal. */
  countryFilter: 'País de la organización',
  countryFilterHelp: 'Organizaciones cuyo identificador principal es de ese país. Si buscas por un identificador exacto, el país ya va incluido.',
  anyCountry: 'Todos los países',
  countryChip: (country: string) => `País ${country}`,
  removeCountry: (country: string) => `Quitar el filtro de país ${country}`,
  scheme: 'Esquema',
  value: 'Valor',
  roleChip: 'Rol',
  roleFilter: 'Roles vigentes',
  roleFilterHelp: 'Organizaciones que tengan alguno de los roles elegidos. Hasta 10.',
  /** Chip con varios roles: «Rol: Cliente y Proveedor», «Rol: Cliente, Proveedor y 1 más». */
  rolesSummary: (names: readonly string[]) => (names.length <= 2 ? names.join(' y ') : `${names.slice(0, 2).join(', ')} y ${names.length - 2} más`),
  anyRole: 'Todos los roles',
  /** PROP-MDM-006 §9.3: P-01 `businessUnitCode`. */
  businessUnitFilter: 'Unidad de negocio',
  businessUnitFilterHelp: 'Empresas del grupo que hoy operan alguna de las unidades elegidas. Hasta 10.',
  anyBusinessUnit: 'Todas las unidades',
  statusFilter: 'Estado',
  currentStatuses: 'Activas y suspendidas',
  clearFilters: 'Limpiar filtros',
  newOrganization: 'Nueva organización',
  loadMore: 'Cargar más',
  loading: 'las organizaciones',
  caption: (total: number) => `Organizaciones, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  count: (total: number) => (total === 1 ? '1 organización' : `${total} organizaciones`),
  noPrimary: 'Sin identificador primario vigente',
  noRoles: 'Sin roles vigentes',
  idleTitle: 'Busca una organización para ver resultados.',
  idleHelp: 'Escribe un nombre, un código o un identificador, o elige un rol o un estado.',
  emptyText: (text: string) => `Ninguna organización coincide con «${text}».`,
  emptyTextHelp: 'Prueba con el identificador: es la búsqueda más segura.',
  emptyIdentifier: (scheme: string, value: string) => `No hay ninguna organización con ${scheme} ${value}, ni vigente ni vencido.`,
  emptyFilters: 'Ninguna organización coincide con estos filtros.',
  /** «Indica también el {país · esquema · valor} para buscar por identificador.» */
  identifierMissing: (field: IdentifierField) => `Indica también el ${FIELD_NAME[field]} para buscar por identificador.`,
} as const;

export const COLUMN_TEXTS = {
  code: 'Código',
  legalName: 'Razón social',
  tradeName: 'Nombre comercial',
  identifier: 'Identificador',
  roles: 'Roles vigentes',
  status: 'Estado',
  updatedAt: 'Actualizada',
} as const;
