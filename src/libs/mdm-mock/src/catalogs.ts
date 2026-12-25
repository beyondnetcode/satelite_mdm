import { SUITE_SYSTEM_NAMES, type BusinessUnit, type ClassificationScheme, type ContactType, type ExternalSystem, type ExternalSystemObjectType, type EstablishmentKind, type FillingSiteKind, type IdentifierScheme, type PartyRoleType, type RelationshipKind } from '@mdm/contracts';

/**
 * Catálogos de ejemplo (C-01 a C-04). Ilustrativos: la administración de los tipos de establecimiento y de
 * relación no tiene dueño (G-555). Los esquemas de identificador (0.7.0) y los tipos de rol se administran desde MDM (D-046): su carga inicial vive aquí y el
 * almacén guarda la copia que se edita (`MdmMockStore.roleTypes`).
 */

const SEED_AUDIT = { createdAt: '2026-10-26T00:00:00.000+00:00', createdBy: 'carga-inicial', updatedAt: null, updatedBy: null } as const;

export const IDENTIFIER_SCHEMES: readonly IdentifierScheme[] = [
  {
    code: 'PE-RUC',
    countryCode: 'PE',
    name: 'Registro Único de Contribuyentes',
    issuingAuthority: 'SUNAT',
    pattern: '^[0-9]{11}$',
    minLength: 11,
    maxLength: 11,
    isFiscal: true,
    iso6523Icd: null,
    allowedPartyTypes: ['ORGANIZATION', 'PERSON'],
    isActive: true,
    formatHint: null,
    example: null,
    version: 1,
    ...SEED_AUDIT,
  },
  {
    code: 'PE-DNI',
    countryCode: 'PE',
    name: 'Documento Nacional de Identidad',
    issuingAuthority: 'RENIEC',
    pattern: '^[0-9]{8}$',
    minLength: 8,
    maxLength: 8,
    isFiscal: false,
    iso6523Icd: null,
    allowedPartyTypes: ['PERSON'],
    isActive: true,
    formatHint: null,
    example: null,
    version: 1,
    ...SEED_AUDIT,
  },
  {
    code: 'PE-PARTIDA',
    countryCode: 'PE',
    name: 'Partida registral (SUNARP)',
    issuingAuthority: 'SUNARP',
    pattern: '^[0-9]{8}$',
    minLength: 8,
    maxLength: 8,
    isFiscal: false,
    iso6523Icd: null,
    allowedPartyTypes: ['ORGANIZATION'],
    isActive: true,
    formatHint: null,
    example: null,
    version: 1,
    ...SEED_AUDIT,
  },
  {
    code: 'CL-RUT',
    countryCode: 'CL',
    name: 'Rol Único Tributario',
    issuingAuthority: 'SII',
    pattern: '^[0-9]{7,8}[0-9K]$',
    minLength: 8,
    maxLength: 9,
    isFiscal: true,
    iso6523Icd: null,
    allowedPartyTypes: ['ORGANIZATION', 'PERSON'],
    isActive: true,
    formatHint: null,
    example: null,
    version: 1,
    ...SEED_AUDIT,
  },
  {
    code: 'EC-RUC',
    countryCode: 'EC',
    name: 'Registro Único de Contribuyentes (Ecuador)',
    issuingAuthority: 'SRI',
    pattern: '^[0-9]{13}$',
    minLength: 13,
    maxLength: 13,
    isFiscal: true,
    iso6523Icd: null,
    allowedPartyTypes: ['ORGANIZATION', 'PERSON'],
    isActive: false,
    formatHint: null,
    example: null,
    version: 1,
    ...SEED_AUDIT,
  },
  // Catálogo 06 de SUNAT (Anexo VII de la RS 117-2017, D-962): los documentos que emite el Perú y aún no tenían esquema, con la
  // descripción del anexo y sin patrón ni longitud propia (el anexo no los da; límites del modelo, 1 a 50), como `mdm-api`.
  sunatDocument('PE-CE', 'CARNET DE EXTRANJERIA'),
  sunatDocument('PE-CDI', 'CED. DIPLOMATICA DE IDENTIDAD'),
];

function sunatDocument(code: string, name: string): IdentifierScheme {
  return {
    code,
    countryCode: 'PE',
    name,
    issuingAuthority: null,
    pattern: null,
    minLength: 1,
    maxLength: 50,
    isFiscal: false,
    iso6523Icd: null,
    allowedPartyTypes: ['PERSON'],
    isActive: true,
    formatHint: null,
    example: null,
    version: 1,
    createdAt: '2026-11-05T15:00:00.000+00:00',
    createdBy: 'mdm-seed',
    updatedAt: null,
    updatedBy: null,
  };
}

/** Instante y actor de la carga inicial de los catálogos. */
const CATALOG_LOADED_AT = '2024-03-01T14:00:00.000+00:00';
const CATALOG_ACTOR = 'carga-inicial';

type RoleTypeSeed = Pick<PartyRoleType, 'code' | 'name' | 'description' | 'unEdifact3035Code' | 'allowedPartyTypes' | 'requiresFiscalIdentifier'>;

const BOTH: PartyRoleType['allowedPartyTypes'] = ['ORGANIZATION', 'PERSON'];
const ORGANIZATION_ONLY: PartyRoleType['allowedPartyTypes'] = ['ORGANIZATION'];

/**
 * Carga inicial de tipos de rol (D-046): los de la primera entrega más los papeles del sector logístico que faltaban.
 * Los códigos UN/EDIFACT 3035 son los publicados para cada papel y se verifican contra el directorio oficial antes de
 * producción (consecuencia 4 de D-046).
 */
const ROLE_TYPE_SEEDS: readonly RoleTypeSeed[] = [
  { code: 'CUSTOMER', name: 'Cliente', description: 'Compra servicios a una empresa del grupo.', unEdifact3035Code: 'BY', allowedPartyTypes: BOTH, requiresFiscalIdentifier: false },
  { code: 'SUPPLIER', name: 'Proveedor', description: 'Vende bienes o servicios a una empresa del grupo.', unEdifact3035Code: 'SU', allowedPartyTypes: BOTH, requiresFiscalIdentifier: false },
  { code: 'CARRIER', name: 'Transportista', description: null, unEdifact3035Code: 'CA', allowedPartyTypes: ORGANIZATION_ONLY, requiresFiscalIdentifier: false },
  { code: 'CUSTOMS_BROKER', name: 'Agente de aduanas', description: null, unEdifact3035Code: 'CB', allowedPartyTypes: ORGANIZATION_ONLY, requiresFiscalIdentifier: false },
  { code: 'SHIPPING_AGENT', name: 'Agente marítimo', description: null, unEdifact3035Code: 'AE', allowedPartyTypes: ORGANIZATION_ONLY, requiresFiscalIdentifier: false },
  { code: 'INTERNAL_COMPANY', name: 'Empresa del grupo', description: 'Empresa de Organización; exige un identificador fiscal vigente.', unEdifact3035Code: null, allowedPartyTypes: ORGANIZATION_ONLY, requiresFiscalIdentifier: true },
  { code: 'FREIGHT_FORWARDER', name: 'Agente de carga internacional', description: 'Organiza el transporte internacional de la carga por cuenta de otro.', unEdifact3035Code: 'FW', allowedPartyTypes: ORGANIZATION_ONLY, requiresFiscalIdentifier: false },
  { code: 'CONSIGNEE', name: 'Consignatario', description: 'Recibe la carga en destino.', unEdifact3035Code: 'CN', allowedPartyTypes: BOTH, requiresFiscalIdentifier: false },
  { code: 'CONSIGNOR', name: 'Embarcador', description: 'Entrega la carga para su transporte.', unEdifact3035Code: 'CZ', allowedPartyTypes: BOTH, requiresFiscalIdentifier: false },
  { code: 'NOTIFY_PARTY', name: 'Parte a notificar', description: 'Recibe el aviso de llegada de la carga.', unEdifact3035Code: 'NI', allowedPartyTypes: BOTH, requiresFiscalIdentifier: false },
  { code: 'EXPORTER', name: 'Exportador', description: null, unEdifact3035Code: 'EX', allowedPartyTypes: BOTH, requiresFiscalIdentifier: false },
  { code: 'IMPORTER', name: 'Importador', description: null, unEdifact3035Code: 'IM', allowedPartyTypes: BOTH, requiresFiscalIdentifier: false },
  { code: 'WAREHOUSE_KEEPER', name: 'Depositario', description: 'Custodia la mercancía en un almacén o depósito.', unEdifact3035Code: 'WH', allowedPartyTypes: ORGANIZATION_ONLY, requiresFiscalIdentifier: false },
  // G-555 (observación 26): espejo de CatalogSeed.cs; el código 3035 queda vacío hasta que datos maestros lo valide (G-880).
  { code: 'SHIPPING_LINE', name: 'Línea naviera', description: 'Naviera que opera el transporte marítimo de la carga.', unEdifact3035Code: null, allowedPartyTypes: ORGANIZATION_ONLY, requiresFiscalIdentifier: false },
  // PROP-MDM-008 §3.1 (código elegido por el propietario el 2026-11-10): sembrado por migración en todos los entornos. Sin
  // calificador 3035, que ninguna fuente fija (G-1200), y sin identificador fiscal obligatorio: una institución extranjera no tiene RUC.
  {
    code: 'PORT_INSTITUTION',
    name: 'Institución portuaria',
    description: 'Opera o administra un puerto o una instalación portuaria (operador de terminal, empresa o autoridad portuaria).',
    unEdifact3035Code: null,
    allowedPartyTypes: ORGANIZATION_ONLY,
    requiresFiscalIdentifier: false,
  },
];

/**
 * Funciones en un documento de embarque o de aduana (D-074): el mismo socio cambia de una a otra según la operación. Los demás
 * son papeles estables.
 */
const TRANSACTIONAL_ROLES: ReadonlySet<string> = new Set(['CONSIGNEE', 'CONSIGNOR', 'NOTIFY_PARTY', 'EXPORTER', 'IMPORTER']);

/** Tipos de rol de la carga inicial, todos activos y en su versión 1. */
const INITIAL_ROLE_TYPES: readonly PartyRoleType[] = ROLE_TYPE_SEEDS.map((seed) => ({
  ...seed,
  // PROP-MDM-006 DA-06: la migración fija la bandera, `true` solo en INTERNAL_COMPANY; no se edita por API.
  allowsBusinessUnits: seed.code === 'INTERNAL_COMPANY',
  nature: TRANSACTIONAL_ROLES.has(seed.code) ? 'TRANSACTIONAL' : 'STANDING',
  isActive: true,
  version: 1,
  createdAt: CATALOG_LOADED_AT,
  createdBy: CATALOG_ACTOR,
  updatedAt: null,
  updatedBy: null,
}));

/**
 * DATOS DE EJEMPLO, no son de la carga inicial de D-046: tipos que se dieron de alta después, para que «Tipos de rol»
 * muestre un tipo solo para personas y tipos desactivados (uno con roles que lo conservan, `PORT_TERMINAL`, y otro sin
 * ninguno). Sin código UN/EDIFACT 3035: no se afirma un calificador que no se ha verificado.
 */
const EXAMPLE_ROLE_TYPES: readonly PartyRoleType[] = [
  {
    code: 'LEGAL_REPRESENTATIVE',
    name: 'Representante legal',
    description: 'Persona que representa legalmente a una organización ante la aduana.',
    unEdifact3035Code: null,
    allowedPartyTypes: ['PERSON'],
    requiresFiscalIdentifier: false,
    allowsBusinessUnits: false,
    nature: 'STANDING',
    isActive: true,
    version: 1,
    createdAt: '2025-02-10T15:30:00.000+00:00',
    createdBy: 'rosa.medina',
    updatedAt: null,
    updatedBy: null,
  },
  {
    code: 'PORT_TERMINAL',
    name: 'Terminal portuario',
    description: 'Opera un terminal de contenedores o de carga general.',
    unEdifact3035Code: null,
    allowedPartyTypes: ORGANIZATION_ONLY,
    requiresFiscalIdentifier: false,
    allowsBusinessUnits: false,
    nature: 'STANDING',
    isActive: false,
    version: 2,
    createdAt: '2024-06-03T16:00:00.000+00:00',
    createdBy: 'rosa.medina',
    updatedAt: '2025-11-14T17:45:00.000+00:00',
    updatedBy: 'carmen.rios',
  },
  {
    code: 'CARGO_INSURER',
    name: 'Aseguradora de carga',
    description: null,
    unEdifact3035Code: null,
    allowedPartyTypes: ORGANIZATION_ONLY,
    requiresFiscalIdentifier: true,
    allowsBusinessUnits: false,
    nature: 'STANDING',
    isActive: false,
    version: 3,
    createdAt: '2024-09-12T14:20:00.000+00:00',
    createdBy: 'rosa.medina',
    updatedAt: '2026-01-08T13:10:00.000+00:00',
    updatedBy: 'carmen.rios',
  },
];

/** Catálogo de tipos de rol del mock: la carga inicial más los de ejemplo. Cada almacén parte de una copia. */
export const ROLE_TYPES: readonly PartyRoleType[] = [...INITIAL_ROLE_TYPES, ...EXAMPLE_ROLE_TYPES];

/**
 * Esquemas de clasificación (C-37, D-074). DATOS DE EJEMPLO por validar con datos maestros (G-738): las formas jurídicas son las
 * del Perú y el sector usa las letras de sección de la CIIU Rev. 4, con el nombre abreviado.
 */
export const CLASSIFICATION_SCHEMES: readonly ClassificationScheme[] = [
  {
    code: 'LEGAL_FORM',
    name: 'Forma jurídica',
    isActive: true,
    values: [
      { code: 'PE-SA', name: 'Sociedad anónima (S.A.)', isActive: true },
      { code: 'PE-SAC', name: 'Sociedad anónima cerrada (S.A.C.)', isActive: true },
      { code: 'PE-SAA', name: 'Sociedad anónima abierta (S.A.A.)', isActive: true },
      { code: 'PE-SRL', name: 'Sociedad comercial de responsabilidad limitada (S.R.L.)', isActive: true },
      { code: 'PE-EIRL', name: 'Empresa individual de responsabilidad limitada (E.I.R.L.)', isActive: true },
      { code: 'PE-SACS', name: 'Sociedad por acciones cerrada simplificada (S.A.C.S.)', isActive: true },
      { code: 'OTHER', name: 'Otra forma jurídica', isActive: true },
    ],
  },
  {
    code: 'INDUSTRY',
    name: 'Sector (CIIU)',
    isActive: true,
    values: [
      { code: 'A', name: 'Agricultura, ganadería, silvicultura y pesca', isActive: true },
      { code: 'B', name: 'Explotación de minas y canteras', isActive: true },
      { code: 'C', name: 'Industrias manufactureras', isActive: true },
      { code: 'D', name: 'Suministro de electricidad, gas, vapor y aire acondicionado', isActive: true },
      { code: 'E', name: 'Suministro de agua, saneamiento y gestión de residuos', isActive: true },
      { code: 'F', name: 'Construcción', isActive: true },
      { code: 'G', name: 'Comercio al por mayor y al por menor', isActive: true },
      { code: 'H', name: 'Transporte y almacenamiento', isActive: true },
      { code: 'I', name: 'Alojamiento y servicios de comida', isActive: true },
      { code: 'J', name: 'Información y comunicaciones', isActive: true },
      { code: 'K', name: 'Actividades financieras y de seguros', isActive: true },
      { code: 'L', name: 'Actividades inmobiliarias', isActive: true },
      { code: 'M', name: 'Actividades profesionales, científicas y técnicas', isActive: true },
      { code: 'N', name: 'Servicios administrativos y de apoyo', isActive: true },
      { code: 'O', name: 'Administración pública y defensa', isActive: true },
      { code: 'P', name: 'Enseñanza', isActive: true },
      { code: 'Q', name: 'Salud y asistencia social', isActive: true },
      { code: 'R', name: 'Actividades artísticas, de entretenimiento y recreativas', isActive: true },
      { code: 'S', name: 'Otras actividades de servicios', isActive: true },
      { code: 'T', name: 'Hogares como empleadores', isActive: true },
      { code: 'U', name: 'Organizaciones extraterritoriales', isActive: true },
    ],
  },
  {
    code: 'PUBLIC_ENTITY',
    name: 'Entidad pública',
    isActive: true,
    values: [
      { code: 'NATIONAL', name: 'Gobierno nacional', isActive: true },
      { code: 'REGIONAL', name: 'Gobierno regional', isActive: true },
      { code: 'LOCAL', name: 'Gobierno local', isActive: true },
      { code: 'STATE_OWNED', name: 'Empresa del Estado', isActive: true },
    ],
  },
];

export const ESTABLISHMENT_KINDS: readonly EstablishmentKind[] = [
  // Retirado (O16, 0.9.0): «principal» es el indicador `isPrincipal`; se conserva legible en las sedes que ya lo tienen.
  { code: 'HEAD_OFFICE', name: 'Sede principal (en desuso)', isSupported: false, isActive: true },
  { code: 'BRANCH', name: 'Sede', isSupported: true, isActive: true },
  { code: 'PLANT', name: 'Planta', isSupported: true, isActive: true },
  { code: 'WAREHOUSE', name: 'Almacén', isSupported: false, isActive: true },
];

/** Lo que la carga inicial no distingue entre tipos (0.21.0): versión 1 y sin cambios de la regla. */
const SEEDED_KIND = { toRoleRequired: false, version: 1, updatedAt: null, updatedBy: null } as const;

/**
 * La regla de roles replica la siembra de mdm-api (CatalogSeed.RelationshipKindRoleTypes, G-790): mismos códigos. Desde
 * 0.21.0 se mantiene con C-24; el origen de `AGENT_OF` exige regla (`fromRoleRequired`). El almacén guarda la copia que
 * se edita (`MdmMockStore.relationshipKinds`).
 */
export const RELATIONSHIP_KINDS: readonly RelationshipKind[] = [
  { code: 'PARENT_OF', name: 'Matriz de', fromLabel: 'Matriz', toLabel: 'Filial', isActive: true, fromRoleTypeCodes: ['INTERNAL_COMPANY'], toRoleTypeCodes: ['INTERNAL_COMPANY'], fromRoleRequired: false, ...SEEDED_KIND },
  { code: 'GROUP_MEMBER_OF', name: 'Integra el grupo de', fromLabel: 'Integrante', toLabel: 'Cabeza de grupo', isActive: true, fromRoleTypeCodes: ['INTERNAL_COMPANY'], toRoleTypeCodes: ['INTERNAL_COMPANY'], fromRoleRequired: false, ...SEEDED_KIND },
  { code: 'AGENT_OF', name: 'Agente de', fromLabel: 'Agente', toLabel: 'Representada', isActive: true, fromRoleTypeCodes: ['CUSTOMS_BROKER', 'FREIGHT_FORWARDER', 'SHIPPING_AGENT'], toRoleTypeCodes: [], fromRoleRequired: true, ...SEEDED_KIND },
];

/** Sistema interno de la carga inicial (origen `INTERNAL`, G-972): una instancia `PROD`, activo y en su versión 1. */
function internalSystem(code: keyof typeof SUITE_SYSTEM_NAMES, description: string, objectTypes: readonly ExternalSystemObjectType[]): SeedSystem {
  return {
    code,
    name: SUITE_SYSTEM_NAMES[code],
    description,
    origin: 'INTERNAL',
    // Demostración: el responsable de datos maestros ya les dio tipos de objeto (PROP-MDM-006 §3.4), así que admiten referencias.
    acceptsReferences: true,
    instances: [{ code: 'PROD', name: 'Producción', isActive: true }],
    objectTypes,
    isActive: true,
    version: 1,
    createdAt: '2026-10-29T15:00:00.000+00:00',
    createdBy: 'carga-inicial',
    updatedAt: null,
    updatedBy: null,
  };
}

/**
 * Sistema de la suite que la migración de PROP-MDM-006 siembra en todos los entornos (§3.4 y §10): `INTERNAL`, con su nombre
 * canónico, `acceptsReferences: false` y sin instancias ni tipos de objeto. Lo usan las unidades de negocio.
 */
function suiteSystem(code: keyof typeof SUITE_SYSTEM_NAMES, description: string): SeedSystem {
  return {
    code,
    name: SUITE_SYSTEM_NAMES[code],
    description,
    origin: 'INTERNAL',
    acceptsReferences: false,
    instances: [],
    objectTypes: [],
    isActive: true,
    version: 1,
    createdAt: '2026-11-05T15:00:00.000+00:00',
    createdBy: 'carga-inicial',
    updatedAt: null,
    updatedBy: null,
  };
}

/** Sistema de la carga inicial antes de recibir su identificador. */
type SeedSystem = Omit<ExternalSystem, 'id'>;

/**
 * Identificador del sistema (API-MDM-002 0.25.0, `organizacion_arch#ADR-0296` D4): UUID determinista por orden de carga, como
 * `mockUuid` del almacén sin importarlo (el almacén importa este catálogo). No cambia entre cargas.
 */
function systemId(index: number): string {
  return `f5000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
}

const SEED_SYSTEMS: readonly SeedSystem[] = [
  {
    code: 'ERP',
    name: 'ERP corporativo',
    description: 'ERP detrás de XMS: empresas y servicios de venta.',
    // PROP-MDM-006 §3.4: el ERP corporativo lo opera el grupo y no tiene sigla de la suite.
    origin: 'GROUP',
    acceptsReferences: true,
    // PRD-100, BRANCH, CUSTOMER y PURCHASE_SERVICE: demostración (D-962), los que usan las referencias de ejemplo. En mdm-api la
    // migración siembra el ERP con PROD y sus tres tipos en todos los entornos; `seed-demo` le añade estos en Desarrollo.
    instances: [
      { code: 'PROD', name: 'Producción', isActive: true },
      { code: 'PRD-100', name: 'Producción (mandante 100)', isActive: true },
    ],
    objectTypes: [
      { code: 'COMPANY', name: 'Empresa', isActive: true, appliesTo: ['PARTY'] },
      { code: 'ESTABLISHMENT', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT'] },
      { code: 'SALES_SERVICE', name: 'Servicio de venta', isActive: true, appliesTo: ['SERVICE'] },
      { code: 'BRANCH', name: 'Sucursal', isActive: true, appliesTo: ['ESTABLISHMENT'] },
      { code: 'CUSTOMER', name: 'Cliente', isActive: true, appliesTo: ['PARTY'] },
      { code: 'PURCHASE_SERVICE', name: 'Servicio de compra', isActive: true, appliesTo: ['SERVICE'] },
    ],
    isActive: true,
    version: 1,
    createdAt: '2026-10-01T15:00:00.000+00:00',
    createdBy: 'carga-inicial',
    updatedAt: null,
    updatedBy: null,
  },
  {
    ...internalSystem('SIL', 'Operación logística de UNILOG: solicitudes y servicios planificados de los clientes.', [
      { code: 'CUSTOMER', name: 'Cliente', isActive: true, appliesTo: ['PARTY'] },
      { code: 'BRANCH', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT'] },
      { code: 'SERVICE', name: 'Servicio', isActive: true, appliesTo: ['SERVICE'] },
      // Demostración (D-962): el cliente del SIL anterior, que usa una referencia de ejemplo.
      { code: 'CLIENTE', name: 'Cliente del SIL anterior', isActive: true, appliesTo: ['PARTY'] },
    ]),
    instances: [
      { code: 'PROD', name: 'Producción', isActive: true },
      { code: 'LEGADO', name: 'SIL anterior', isActive: true },
    ],
  },
  // PROP-MDM-001 O-3: MDM es el origen de los maestros y no es destino de una referencia externa.
  suiteSystem('MDM', 'Origen de las organizaciones, sedes y servicios que usan los demás sistemas de la suite.'),
  internalSystem('UMS', 'Identidad, inquilinos y permisos de la suite; mantiene su copia local de inquilinos y sedes.', [
    { code: 'TENANT', name: 'Inquilino', isActive: true, appliesTo: ['PARTY'] },
    { code: 'BRANCH', name: 'Sucursal', isActive: true, appliesTo: ['ESTABLISHMENT'] },
  ]),
  internalSystem('XMS', 'Conecta la suite con sistemas externos como el ERP o el TMS.', [
    { code: 'PARTNER', name: 'Socio de negocio', isActive: true, appliesTo: ['PARTY'] },
  ]),
  externalDemoSystem('SAP', 'SAP S/4HANA', 'ERP de clientes de ejemplo: socios de negocio y lugares comerciales.', {
    instance: { code: 'S4P-100', name: 'Producción' },
    objectTypes: [
      { code: 'BUSINESS_PARTNER', name: 'Socio de negocio', isActive: true, appliesTo: ['PARTY'] },
      { code: 'CUSTOMER', name: 'Cliente', isActive: true, appliesTo: ['PARTY'] },
      { code: 'BUSINESS_PLACE', name: 'Lugar de negocio', isActive: true, appliesTo: ['ESTABLISHMENT'] },
    ],
  }),
  // WMS es sigla `Ratificada` de la suite (de terceros): en la demostración pasa a `INTERNAL` (PROP-MDM-006 §10) y conserva
  // su instancia y su tipo de objeto, que usan las referencias de ejemplo.
  {
    ...internalSystem('WMS', 'WMS de ejemplo de los almacenes del Callao.', [{ code: 'SITE', name: 'Sitio', isActive: true, appliesTo: ['ESTABLISHMENT'] }]),
    instances: [{ code: 'CALLAO', name: 'Almacenes del Callao', isActive: true }],
    createdAt: '2026-11-05T15:00:00.000+00:00',
  },
  // Los demás sistemas de la suite (§3.4): los siembra la migración en todos los entornos, sin instancias ni tipos.
  suiteSystem('DT', 'Depósito temporal aduanero.'),
  suiteSystem('CNS', 'Contenedores: patio, inventario y movimientos de contenedores vacíos.'),
  suiteSystem('TMS', 'Planificación y seguimiento del transporte terrestre.'),
  suiteSystem('CMS', 'Gestión comercial: cotizaciones y contratos.'),
  suiteSystem('YMS', 'Patios: citas y control de entradas y salidas.'),
];

export const EXTERNAL_SYSTEMS: ReadonlyArray<ExternalSystem & { readonly id: string }> = SEED_SYSTEMS.map((system, index) => ({ id: systemId(index), ...system }));

/**
 * Sistema externo de DEMOSTRACIÓN (decisión del propietario del 2026-11-05, D-962): lo usan las referencias de ejemplo y
 * `seed-demo` lo da de alta solo en Desarrollo; no forma parte de la carga inicial de mdm-api.
 */
function externalDemoSystem(
  code: string,
  name: string,
  description: string,
  entries: { readonly instance: { readonly code: string; readonly name: string }; readonly objectTypes: readonly ExternalSystemObjectType[] },
): SeedSystem {
  return {
    code,
    name,
    description,
    // PROP-MDM-006 §10: el SAP de la demostración es un sistema de clientes; no se ofrece a las unidades de negocio.
    origin: 'CUSTOMER',
    acceptsReferences: true,
    instances: [{ ...entries.instance, isActive: true }],
    objectTypes: entries.objectTypes,
    isActive: true,
    version: 1,
    createdAt: '2026-11-05T15:00:00.000+00:00',
    createdBy: 'carga-inicial',
    updatedAt: null,
    updatedBy: null,
  };
}

/**
 * Carga inicial del catálogo de tipos de contacto (C-19, 0.20.0, §3.11): los que nombra la decisión del propietario del
 * 2026-11-04. SUPUESTO a validar por el responsable de datos maestros; ninguno es fijo en el código.
 */
/**
 * Tipos de lugar de llenado (DA-08): catálogo de solo lectura sembrado con «(propuesta)» hasta que negocio los valide,
 * como en `mdm-api` (solo en Desarrollo).
 */
export const FILLING_SITE_KINDS: readonly FillingSiteKind[] = [
  { code: 'FIELD', name: 'Fundo (propuesta)', isActive: true },
  { code: 'OTHER', name: 'Otro (propuesta)', isActive: true },
  { code: 'PACKING_PLANT', name: 'Planta de empaque (propuesta)', isActive: true },
  { code: 'WAREHOUSE', name: 'Almacén (propuesta)', isActive: true },
];

export const CONTACT_TYPES: readonly ContactType[] = [
  { code: 'BILLING', name: 'Cobranza', description: 'Facturación y cobranza de los servicios.', isActive: true, version: 1, ...SEED_AUDIT },
  { code: 'COMMERCIAL', name: 'Comercial', description: 'Relación comercial, cotizaciones y contratos.', isActive: true, version: 1, ...SEED_AUDIT },
  { code: 'CUSTOMS', name: 'Aduanas', description: 'Trámites y documentos aduaneros.', isActive: true, version: 1, ...SEED_AUDIT },
  { code: 'OPERATIONS', name: 'Operaciones', description: 'Coordinación diaria de las operaciones logísticas.', isActive: true, version: 1, ...SEED_AUDIT },
];

/**
 * Unidades de negocio de la demostración (PROP-MDM-006 §10, DA-13): las tres que nombró el propietario, marcadas
 * «(propuesta)» porque no son dato oficial; `seed-proposals` las siembra solo en Desarrollo. Fuera de Development el
 * catálogo nace vacío y el responsable da de alta las reales con C-28.
 */
export const BUSINESS_UNITS: readonly BusinessUnit[] = [
  { code: 'DEPOT', name: 'Depósito (propuesta)', description: 'Depósito temporal y almacenamiento de carga.', isActive: true, version: 1, createdAt: '2026-11-05T15:00:00.000+00:00', createdBy: 'mdm-seed', updatedAt: null, updatedBy: null },
  { code: 'EMPTY_CONTAINERS', name: 'Contenedores vacíos (propuesta)', description: 'Depósito, inspección y reparación de contenedores vacíos.', isActive: true, version: 1, createdAt: '2026-11-05T15:00:00.000+00:00', createdBy: 'mdm-seed', updatedAt: null, updatedBy: null },
  { code: 'TRANSPORT', name: 'Transportes (propuesta)', description: 'Transporte terrestre de carga y contenedores.', isActive: true, version: 1, createdAt: '2026-11-05T15:00:00.000+00:00', createdBy: 'mdm-seed', updatedAt: null, updatedBy: null },
];
