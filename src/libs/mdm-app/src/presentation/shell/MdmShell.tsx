import { FRAME_TEXTS, SystemFrame, type SystemEntry } from '@suite/header';
import { use, type ReactNode } from 'react';
import type { MdmAction } from '../../domain/permissions.ts';
import { canOpen, configurationHomePath, CONFIGURATION_SECTIONS } from '../mdm-access.ts';
import { sessionRoleLabel } from '../role-label.ts';
import { localized } from '@suite/ui';
import { TAX_CATALOG_KIND_TEXTS } from '../features/tax-catalogs/texts.ts';
import { useServesTenants } from '../../application/party-api.ts';
import { MdmTenantTypeContext, withPlatformData } from '../../application/platform-data.ts';
import { useMdmSession } from '../../application/session-context.ts';
import { useSystemSwitcher } from './suite-systems.ts';
import { ORGANIZATIONS_TEXTS } from '../features/organizations/texts.ts';
import { SUITE_TENANT_TEXTS } from '../features/suite-tenants/texts.ts';
import { IDENTIFIER_SCHEME_TEXTS } from '../features/identifier-schemes/texts.ts';
import { EXTERNAL_SYSTEM_TEXTS } from '../features/external-systems/texts.ts';
import { ROLE_TYPE_TEXTS } from '../features/role-types/texts.ts';
import { CONTACT_TYPE_TEXTS } from '../features/contact-types/texts.ts';
import { BUSINESS_UNIT_TEXTS } from '../features/business-units/texts.ts';
import { RELATIONSHIP_KIND_TEXTS } from '../features/relationship-kinds/texts.ts';
import { COUNTRY_SETTINGS_TEXTS } from '../features/country-settings/texts.ts';
import { CURRENCY_TEXTS } from '../features/currencies/texts.ts';
import { SERVICE_CATALOG_TEXTS } from '../features/service-catalogs/texts.ts';
import { OPERATION_TYPE_PAGE_TEXTS } from '../features/operation-types/texts.ts';
import { CONTAINER_PAGE_TEXTS } from '../features/containers/texts.ts';
import { CARGO_TYPES_PAGE_TEXTS } from '../features/cargo-types/texts.ts';
import { DANGEROUS_GOODS_PAGE_TEXTS } from '../features/dangerous-goods/texts.ts';
import { LOCATION_TEXTS } from '../features/locations/texts.ts';
import { PORT_TEXTS } from '../features/ports/texts.ts';
import { PORT_INSTITUTION_TEXTS } from '../features/port-institutions/texts.ts';
import { VESSEL_TEXTS } from '../features/vessels/texts.ts';
import { PRODUCT_TEXTS } from '../features/products/texts.ts';
import { CODE_SCHEME_TEXTS, SOURCE_TEXTS } from '../features/geo-catalogs/texts.ts';
import { CONFIGURATION_TEXTS } from '../features/configuration/texts.ts';
import { CONNECTIONS_TEXTS } from '../features/connections/texts.ts';
import {
  BUSINESS_UNITS_PATH,
  CODE_SCHEMES_PATH,
  CONTACT_TYPES_PATH,
  GEO_SOURCES_PATH,
  CONTAINERS_PATH,
  DANGEROUS_GOODS_PATH,
  CARGO_TYPES_PATH,
  DETRACTION_CODES_PATH,
  EXTERNAL_SYSTEMS_PATH,
  GEOGRAPHY_PATH,
  IDENTIFIER_SCHEMES_PATH,
  OPERATION_TYPES_PATH,
  ORGANIZATIONS_PATH,
  PORTS_PATH,
  PORT_INSTITUTIONS_PATH,
  PRODUCTS_PATH,
  RELATIONSHIP_KINDS_PATH,
  ROLE_TYPES_PATH,
  SERVICE_CATEGORIES_PATH,
  SERVICES_PATH,
  SITE_LOCATIONS_PATH,
  UNITS_OF_MEASURE_PATH,
  COUNTRY_SETTINGS_PATH,
  CURRENCIES_PATH,
  TAX_AFFECTATION_TYPES_PATH,
  TENANTS_PATH,
  CONFIGURATION_PATH,
  CONNECTIONS_PATH,
  VESSELS_PATH,
  mdmScreenKey,
} from '../mdm-roots.ts';

/** Grupos y destinos del riel sin texto propio de su pantalla (G-703). */
const SHELL_TEXTS = localized({
  es: { parties: 'Partes', locations: 'Ubicaciones', geography: 'Geografía', foreignTrade: 'Comercio exterior', services: 'Servicios', catalogs: 'Catálogos', configuration: 'Configuración' },
  en: { parties: 'Parties', locations: 'Locations', geography: 'Geography', foreignTrade: 'Foreign trade', services: 'Services', catalogs: 'Catalogs', configuration: 'Settings' },
});

/**
 * Destinos de MDM (UI-MDM-001 §3.1), agrupados por cómo piensa quien los usa: quién (Partes), dónde (Ubicaciones), con
 * qué se opera (Comercio exterior), qué se vende y cómo tributa (Servicios), con qué se clasifica (Catálogos) y cómo se
 * configura MDM para el tenant (Configuración, la zona Studio, al final porque se usa poco; D-061). Cada destino lleva un icono distinto del conjunto cerrado de `@suite/ui`. Qué destinos ve cada rol, en
 * `destinationsFor`. Orden aprobado por el propietario el 2026-11-04.
 */
function destinations(): readonly SystemEntry[] {
  // Se arma al pintar: las etiquetas siguen al idioma elegido (G-703).
  const T = SHELL_TEXTS;
  return [
    {
      id: 'partes',
      label: T.parties,
      // «Organizaciones» (P-MDM-01), activo también en la ficha y en el alta. Los roles (cliente, proveedor…) son un
      // filtro de esta pantalla, no destinos propios. «Inquilinos» va a su lado, solo con `tenant.read` (D-081) y con `mdm-api` detrás (D-084).
      items: [
        { path: ORGANIZATIONS_PATH, label: ORGANIZATIONS_TEXTS.title, icon: 'group' },
        { path: TENANTS_PATH, label: SUITE_TENANT_TEXTS.title, icon: 'grid_view' },
      ],
    },
    {
      id: 'ubicaciones',
      label: T.locations,
      // «Sitios» (API-MDM-007) son los almacenes, plantas o patios concretos; «Geografía», los lugares donde están.
      // «Geografía» (D-048) y «Puertos» (P-CEX-05, UX-MDM-005 §4.1): los lugares UN/LOCODE con su importación. «Puertos e
      // instituciones» (PROP-MDM-008 §6) va tras «Puertos»: leer es `logistics.read`, de todos; mantener, `logistics.maintain`.
      items: [
        { path: GEOGRAPHY_PATH, label: T.geography, icon: 'public' },
        { path: SITE_LOCATIONS_PATH, label: LOCATION_TEXTS.title, icon: 'warehouse' },
        { path: PORTS_PATH, label: PORT_TEXTS.title, icon: 'anchor' },
        { path: PORT_INSTITUTIONS_PATH, label: PORT_INSTITUTION_TEXTS.title, icon: 'link' },
      ],
    },
    {
      id: 'comercio-exterior',
      label: T.foreignTrade,
      items: [
        // «Tipos de operación» (P-CEX-01, UX-MDM-005 §4.1), con su pestaña «Regímenes», que no es entrada del menú.
        { path: OPERATION_TYPES_PATH, label: OPERATION_TYPE_PAGE_TEXTS.title, icon: 'directions_boat' },
        // «Contenedores» (P-CEX-03, UX-MDM-005 §4.1): tipos, tamaños y tecnologías, cada pestaña con su dirección.
        { path: CONTAINERS_PATH, label: CONTAINER_PAGE_TEXTS.title, icon: 'inventory_2' },
        // «Clases IMO» (API-MDM-005 0.6.0 §3.7 y §3.8): categorías e IMO, cada pestaña con su dirección.
        { path: DANGEROUS_GOODS_PATH, label: DANGEROUS_GOODS_PAGE_TEXTS.title, icon: 'warning' },
        // «Tipos de carga» (API-MDM-005 0.7.0 §3.10 y §3.11, propuesta): tipos de producto y de embarque, trasladados desde SIL.
        { path: CARGO_TYPES_PATH, label: CARGO_TYPES_PAGE_TEXTS.title, icon: 'local_shipping' },
        // «Naves» y «Productos» (API-MDM-005 0.8.0 §3.12 y §3.13, PROP-MDM-009 §9.1): leer es `vessel.read` y `product.read`, de
        // todos; mantener, `vessel.maintain` y `product.maintain`.
        { path: VESSELS_PATH, label: VESSEL_TEXTS.title, icon: 'sailing' },
        { path: PRODUCTS_PATH, label: PRODUCT_TEXTS.title, icon: 'category' },
      ],
    },
    {
      id: 'servicios',
      label: T.services,
      items: [
        // «Servicios» (UI-MDM-003 §1, P-SRV-01, D-058) y sus catálogos: categorías y unidades (P-SRV-04 y P-SRV-05,
        // UI-MDM-003 §6) y los tributarios (P-SRV-06 y P-SRV-07, §7; solo con `service.approve`). «Paquetes» (P-CEX-04) se
        // retiró el 2026-11-04: el servicio integral logístico es una casilla del servicio.
        { path: SERVICES_PATH, label: T.services, icon: 'design_services' },
        { path: SERVICE_CATEGORIES_PATH, label: SERVICE_CATALOG_TEXTS.categories.title, icon: 'tag' },
        { path: UNITS_OF_MEASURE_PATH, label: SERVICE_CATALOG_TEXTS.units.title, icon: 'tune' },
        { path: TAX_AFFECTATION_TYPES_PATH, label: TAX_CATALOG_KIND_TEXTS.affectation.title, icon: 'add' },
        { path: DETRACTION_CODES_PATH, label: TAX_CATALOG_KIND_TEXTS.detraction.title, icon: 'remove' },
      ],
    },
    {
      id: 'catalogos',
      label: T.catalogs,
      items: [
        // Catálogos de partes: «Tipos de rol» (P-MDM-04, D-046), «Tipos de relación» (P-MDM-07, 0.21.0) y «Tipos de
        // contacto» (P-MDM-09, 0.20.0), estos dos solo para quien administra los catálogos, «Tipos de documento» (P-MDM-06)
        // y «Sistemas externos» (P-MDM-05, G-564). «Unidades de negocio» (P-MDM-10) va tras «Tipos de contacto».
        { path: ROLE_TYPES_PATH, label: ROLE_TYPE_TEXTS.title, icon: 'list_alt' },
        { path: RELATIONSHIP_KINDS_PATH, label: RELATIONSHIP_KIND_TEXTS.title, icon: 'content_copy' },
        { path: IDENTIFIER_SCHEMES_PATH, label: IDENTIFIER_SCHEME_TEXTS.title, icon: 'description' },
        { path: CONTACT_TYPES_PATH, label: CONTACT_TYPE_TEXTS.title, icon: 'person' },
        // «Unidades de negocio» (P-MDM-10, PROP-MDM-006 §9.3): sigue a P-MDM-09; solo para quien administra los catálogos.
        { path: BUSINESS_UNITS_PATH, label: BUSINESS_UNIT_TEXTS.title, icon: 'account_tree' },
        { path: EXTERNAL_SYSTEMS_PATH, label: EXTERNAL_SYSTEM_TEXTS.title, icon: 'apps' },
        // «Configuración regional» por país y «Monedas» (D-070): personalización, no lugares; por eso no van en «Ubicaciones».
        { path: COUNTRY_SETTINGS_PATH, label: COUNTRY_SETTINGS_TEXTS.title, icon: 'schedule' },
        { path: CURRENCIES_PATH, label: CURRENCY_TEXTS.title, icon: 'receipt_long' },
        // Catálogos de geografía: «Esquemas de código» y «Fuentes y licencias» (P-GEO-14 y P-GEO-15, UX-MDM-002 §4.1).
        // Sus direcciones viven bajo Geografía; el riel marca activo el destino más específico.
        { path: CODE_SCHEMES_PATH, label: CODE_SCHEME_TEXTS.title, icon: 'view_column' },
        { path: GEO_SOURCES_PATH, label: SOURCE_TEXTS.title, icon: 'storage' },
      ],
    },
    {
      id: 'configuracion',
      label: T.configuration,
      // Todo lo que el tenant ajusta de MDM, cada cosa con su nombre (D-061): las conexiones de sus sistemas (D-060,
      // prototipo). «Comunicación y red» es técnica (D-062), la marca es de toda la suite (D-063) e «Inquilinos» va en
      // «Partes» (D-081): no van aquí. Hoy las ve todo rol; quién puede entrar, en G-654.
      items: [
        ...[
          { path: CONNECTIONS_PATH, label: CONNECTIONS_TEXTS.title, icon: 'send' as const },
        ].filter((section) => CONFIGURATION_SECTIONS.includes(section.path)),
      ],
    },
  ];
}

/**
 * Destinos que, además de la lectura de su área, exigen un permiso propio; sin él no figuran. «Tipos de relación» (0.21.0),
 * «Tipos de contacto» (0.20.0) y «Unidades de negocio» (PROP-MDM-006) solo se mantienen (`party.catalog_admin`); los catálogos
 * tributarios, solo con `service.approve` y fuera de un tenant cliente (UI-MDM-003 §7, D-119).
 */
const REQUIRED_ACTION: ReadonlyMap<string, MdmAction> = new Map<string, MdmAction>([
  [RELATIONSHIP_KINDS_PATH, 'relationshipKind.maintain'],
  [CONTACT_TYPES_PATH, 'contactType.maintain'],
  [BUSINESS_UNITS_PATH, 'businessUnit.maintain'],
  [TAX_AFFECTATION_TYPES_PATH, 'taxCatalog.maintain'],
  [DETRACTION_CODES_PATH, 'taxCatalog.maintain'],
]);

/**
 * Los destinos que ve el rol: los de las áreas que lee (`canOpen`) cuyo permiso propio tiene (`REQUIRED_ACTION`); «Inquilinos», solo si `mdm-api` lo sirve (D-084). Un grupo sin
 * destinos no figura.
 */
function destinationsFor(can: (action: MdmAction) => boolean, servesTenants: boolean): readonly SystemEntry[] {
  const hidden = (path: string) => {
    const required = REQUIRED_ACTION.get(path);
    return !canOpen(path, can) || (path === TENANTS_PATH && !servesTenants) || (required !== undefined && !can(required));
  };
  return destinations().flatMap<SystemEntry>((entry) => {
    if (!('items' in entry)) return hidden(entry.path) ? [] : [entry];
    const items = entry.items.filter((item) => !hidden(item.path));
    return items.length === 0 ? [] : [{ ...entry, items }];
  });
}

/**
 * El acceso a la configuración (Studio) de la cabecera, solo para quien puede abrir alguna de sus secciones (G-699); sin
 * ninguna, no figura. Un enlace a una pantalla «Sin acceso» es enumerar lo que no se tiene.
 */
function studioLinkFor(can: (action: MdmAction) => boolean): { settingsLink?: { to: string; label: string } } {
  if (configurationHomePath(can) === null) return {};
  return { settingsLink: { to: CONFIGURATION_PATH, label: CONFIGURATION_TEXTS.headerLink } };
}

/**
 * Marco de MDM (UI-MDM-001 §3.1): el mismo marco común que SIL (`SystemFrame` de `@suite/header`, ADR-0245 D4.1),
 * con la cabecera de la suite y el riel de MDM (G-584). El riel solo lleva destinos: las acciones («Nueva
 * organización») van en el contexto de su pantalla. Sin pie institucional: pantallas densas, como SIL.
 */
export function MdmShell({
  tenantName,
  tenantCode,
  children,
}: {
  /**
   * El tenant de la sesión: MDM se segmenta solo por tenant (D-059), así que la cabecera dice «Rol · Tenant», sin sede ni
   * unidad de negocio.
   */
  readonly tenantName: string;
  /** Para la pista del tenant de los enlaces de «Cambiar de sistema». */
  readonly tenantCode: string;
  readonly children: ReactNode;
}) {
  const session = useMdmSession();
  const servesTenants = useServesTenants();
  const tenantType = use(MdmTenantTypeContext);
  // Con `mdm-api` detrás, un tenant cliente no mantiene los datos de la plataforma: su menú tampoco los ofrece (D-069).
  const { can } = servesTenants ? withPlatformData(session, tenantType) : session;
  const systemSwitcher = useSystemSwitcher(tenantCode);
  return (
    <SystemFrame
      systemName="MDM"
      systemSwitcher={systemSwitcher}
      destinations={destinationsFor(can, servesTenants)}
      signIn={{ fullName: session.displayName, roleLabel: sessionRoleLabel(session), site: tenantName, siteLabel: FRAME_TEXTS.tenant }}
      screenKey={mdmScreenKey}
      {...studioLinkFor(session.can)}
    >
      {/* Centrada en la ventana, no en el hueco que deja el riel (G-803). */}
      <div className="w-full window-column-400">{children}</div>
    </SystemFrame>
  );
}
