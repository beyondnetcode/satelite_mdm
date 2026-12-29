import { lazy } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router';
import { useInPartyApiArea } from '../application/party-api.ts';
import { useMdmSession } from '../application/session-context.ts';
import { NoAccess } from './common/NoAccess.tsx';
import { NotFound } from './common/NotFound.tsx';
import { localized } from '@suite/ui';
import { PartyArea } from './PartyArea.tsx';
import { canOpen, configurationHomePath, mdmHomePath } from './mdm-access.ts';
import { NEW_ORGANIZATION_PATH, ORGANIZATIONS_PATH, organizationPath } from './mdm-roots.ts';
import { OrganizationsPage } from './features/organizations/OrganizationsPage.tsx';
import { isPartySection } from './features/party/party-sections.ts';

/** Textos propios del enrutado (G-703). */
const ROUTES_TEXTS = localized({
  es: { notFound: 'La dirección que abriste no existe en MDM.' },
  en: { notFound: 'The address you opened does not exist in MDM.' },
});

/**
 * Prototipo «Conexiones» (PADR-SSM-006 y 008 de satelite_ssm): solo en desarrollo y en builds de demo. La condición va
 * literal aquí para que el empaquetador descarte también el chunk en producción (misma razón que `AccessPrototypeHost`).
 */
const ConnectionsPage =
  import.meta.env.DEV || import.meta.env.VITE_MDM_MOCK_ACCESS === 'true'
    ? lazy(() => import('./features/connections/ConnectionsPage.tsx').then((m) => ({ default: m.ConnectionsPage })))
    : null;

/** «Comunicación y red» (D-053): ajustes técnicos para probar el prototipo; mismas condiciones, y sin entrada en el menú (D-062). */
const ConfigurationPage =
  import.meta.env.DEV || import.meta.env.VITE_MDM_MOCK_ACCESS === 'true'
    ? lazy(() => import('./features/configuration/ConfigurationPage.tsx').then((m) => ({ default: m.ConfigurationPage })))
    : null;

// Organizaciones es la pantalla de entrada (LCP) y va en el chunk de la entrada; las demás se cargan al navegar a ellas.
const PartyPage = lazy(() => import('./features/party/PartyPage.tsx').then((m) => ({ default: m.PartyPage })));
const NewOrganizationPage = lazy(() => import('./features/registration/NewOrganizationPage.tsx').then((m) => ({ default: m.NewOrganizationPage })));
const LocationsPage = lazy(() => import('./features/locations/LocationsPage.tsx').then((m) => ({ default: m.LocationsPage })));
const RoleTypesPage = lazy(() => import('./features/role-types/RoleTypesPage.tsx').then((m) => ({ default: m.RoleTypesPage })));
const ExternalSystemsPage = lazy(() => import('./features/external-systems/ExternalSystemsPage.tsx').then((m) => ({ default: m.ExternalSystemsPage })));
const RelationshipKindsPage = lazy(() => import('./features/relationship-kinds/RelationshipKindsPage.tsx').then((m) => ({ default: m.RelationshipKindsPage })));
const ContactTypesPage = lazy(() => import('./features/contact-types/ContactTypesPage.tsx').then((m) => ({ default: m.ContactTypesPage })));
const BusinessUnitsPage = lazy(() => import('./features/business-units/BusinessUnitsPage.tsx').then((m) => ({ default: m.BusinessUnitsPage })));
const IdentifierSchemesPage = lazy(() => import('./features/identifier-schemes/IdentifierSchemesPage.tsx').then((m) => ({ default: m.IdentifierSchemesPage })));
const GeographyPage = lazy(() => import('./features/geography/GeographyPage.tsx').then((m) => ({ default: m.GeographyPage })));
const CountryDetailPage = lazy(() => import('./features/geography/CountryDetailPage.tsx').then((m) => ({ default: m.CountryDetailPage })));
const PlaceDetailPage = lazy(() => import('./features/geography/PlaceDetailPage.tsx').then((m) => ({ default: m.PlaceDetailPage })));
const SuccessionsPage = lazy(() => import('./features/geography/SuccessionsPage.tsx').then((m) => ({ default: m.SuccessionsPage })));
const SuccessionReviewPage = lazy(() => import('./features/geography/SuccessionReviewPage.tsx').then((m) => ({ default: m.SuccessionReviewPage })));
const PostalZonesPage = lazy(() => import('./features/geography/PostalZonesPage.tsx').then((m) => ({ default: m.PostalZonesPage })));
const CodeSchemesPage = lazy(() => import('./features/geo-catalogs/CodeSchemesPage.tsx').then((m) => ({ default: m.CodeSchemesPage })));
const CodeSchemeDetailPage = lazy(() => import('./features/geo-catalogs/CodeSchemeDetailPage.tsx').then((m) => ({ default: m.CodeSchemeDetailPage })));
const SourcesPage = lazy(() => import('./features/geo-catalogs/SourcesPage.tsx').then((m) => ({ default: m.SourcesPage })));
const SourceDetailPage = lazy(() => import('./features/geo-catalogs/SourceDetailPage.tsx').then((m) => ({ default: m.SourceDetailPage })));
const NewServicePage = lazy(() => import('./features/services/NewServicePage.tsx').then((m) => ({ default: m.NewServicePage })));
const ServicePage = lazy(() => import('./features/services/ServicePage.tsx').then((m) => ({ default: m.ServicePage })));
const ServicesPage = lazy(() => import('./features/services/ServicesPage.tsx').then((m) => ({ default: m.ServicesPage })));
const OperationTypesPage = lazy(() => import('./features/operation-types/OperationTypesPage.tsx').then((m) => ({ default: m.OperationTypesPage })));
const ContainersPage = lazy(() => import('./features/containers/ContainersPage.tsx').then((m) => ({ default: m.ContainersPage })));
const CargoTypesPage = lazy(() => import('./features/cargo-types/CargoTypesPage.tsx').then((m) => ({ default: m.CargoTypesPage })));
const DangerousGoodsPage = lazy(() => import('./features/dangerous-goods/DangerousGoodsPage.tsx').then((m) => ({ default: m.DangerousGoodsPage })));
const PortsPage = lazy(() => import('./features/ports/PortsPage.tsx').then((m) => ({ default: m.PortsPage })));
const PortDetailPage = lazy(() => import('./features/ports/PortDetailPage.tsx').then((m) => ({ default: m.PortDetailPage })));
const PortImportsPage = lazy(() => import('./features/ports/PortImportsPage.tsx').then((m) => ({ default: m.PortImportsPage })));
const PortImportReviewPage = lazy(() => import('./features/ports/PortImportReviewPage.tsx').then((m) => ({ default: m.PortImportReviewPage })));
const VesselsPage = lazy(() => import('./features/vessels/VesselsPage.tsx').then((m) => ({ default: m.VesselsPage })));
const ProductsPage = lazy(() => import('./features/products/ProductsPage.tsx').then((m) => ({ default: m.ProductsPage })));
const PortInstitutionsPage = lazy(() => import('./features/port-institutions/PortInstitutionsPage.tsx').then((m) => ({ default: m.PortInstitutionsPage })));
const ServiceCategoriesPage = lazy(() => import('./features/service-catalogs/ServiceCategoriesPage.tsx').then((m) => ({ default: m.ServiceCategoriesPage })));
const UnitsOfMeasurePage = lazy(() => import('./features/service-catalogs/UnitsOfMeasurePage.tsx').then((m) => ({ default: m.UnitsOfMeasurePage })));
const CountrySettingsPage = lazy(() => import('./features/country-settings/CountrySettingsPage.tsx').then((m) => ({ default: m.CountrySettingsPage })));
const CurrenciesPage = lazy(() => import('./features/currencies/CurrenciesPage.tsx').then((m) => ({ default: m.CurrenciesPage })));
const TaxAffectationTypesPage = lazy(() => import('./features/tax-catalogs/TaxCatalogsPage.tsx').then((m) => ({ default: m.TaxAffectationTypesPage })));
const DetractionCodesPage = lazy(() => import('./features/tax-catalogs/TaxCatalogsPage.tsx').then((m) => ({ default: m.DetractionCodesPage })));
const TenantsPage = lazy(() => import('./features/tenants/TenantsPage.tsx').then((m) => ({ default: m.TenantsPage })));
const TenantPage = lazy(() => import('./features/tenants/TenantPage.tsx').then((m) => ({ default: m.TenantPage })));
const SuiteTenantsPage = lazy(() => import('./features/suite-tenants/SuiteTenantsPage.tsx').then((m) => ({ default: m.SuiteTenantsPage })));
const SuiteTenantPage = lazy(() => import('./features/suite-tenants/SuiteTenantPage.tsx').then((m) => ({ default: m.SuiteTenantPage })));

/**
 * `/socios-de-negocio/{id}/roles` lleva a la sección de la ficha, que vive en `?seccion=` (como en Servicios, donde la
 * pestaña va en la ruta); una sección que no existe es el 404 de MDM.
 */
function PartySectionRedirect() {
  const { partyId, section } = useParams();
  if (partyId === undefined || !isPartySection(section)) return <NotFound message={ROUTES_TEXTS.notFound} />;
  return <Navigate to={`${organizationPath(partyId)}?seccion=${section}`} replace />;
}

/**
 * Guarda por área (`mdm-access.ts`): una dirección de un área que el rol no lee no monta su pantalla (ni consulta nada) y dice
 * que no tiene acceso (`SERVICE_OWNER` de `permissions.ts`). «Socios de negocio» es además la entrada de MDM desde el inicio de
 * la suite (`SUITE_CATALOG`): quien no lee partes llega a su pantalla de inicio, no a «Sin acceso».
 */
function AreaGuard() {
  const session = useMdmSession();
  const { pathname } = useLocation();
  if (canOpen(pathname, session.can)) return <Outlet />;
  if (pathname === ORGANIZATIONS_PATH || pathname === `${ORGANIZATIONS_PATH}/`) return <Navigate to={mdmHomePath(session.can)} replace />;
  return <NoAccess />;
}

function TenantsScreen() {
  return useInPartyApiArea() ? <SuiteTenantsPage /> : <TenantsPage />;
}

function TenantScreen() {
  return useInPartyApiArea() ? <SuiteTenantPage /> : <TenantPage />;
}

/** La dirección anterior de «Socios de negocio» (D-074): los enlaces guardados y los de otros sistemas siguen llegando, con su consulta. */
function FormerOrganizationsRedirect() {
  const { '*': rest = '' } = useParams();
  const { search } = useLocation();
  const target = rest === 'nueva' ? NEW_ORGANIZATION_PATH : rest === '' ? ORGANIZATIONS_PATH : `${ORGANIZATIONS_PATH}/${rest}`;
  return <Navigate to={{ pathname: target, search }} replace />;
}

/** `/mdm` lleva a la pantalla de inicio del rol (`mdmHomePath`). */
function MdmHome() {
  const session = useMdmSession();
  return <Navigate to={mdmHomePath(session.can)} replace />;
}

/** `/mdm/configuracion` lleva a la primera sección de la configuración que la persona puede abrir (D-061). */
function ConfigurationHome() {
  const session = useMdmSession();
  const { search } = useLocation();
  const pathname = configurationHomePath(session.can);
  return pathname === null ? <NoAccess /> : <Navigate to={{ pathname, search }} replace />;
}

/**
 * Rutas de MDM, relativas a `/mdm` (D-026, SU-MDM-13): `/mdm/socios-de-negocio` (P-MDM-01),
 * `/mdm/socios-de-negocio/nuevo` (P-MDM-03), `/mdm/socios-de-negocio/{id}` (P-MDM-02), `/mdm/tipos-de-rol` (P-MDM-04,
 * D-046), `/mdm/sistemas-externos` (P-MDM-05, G-564), `/mdm/tipos-de-documento` (P-MDM-06, 0.7.0), `/mdm/tipos-de-relacion` (P-MDM-07, 0.21.0), `/mdm/tipos-de-contacto` (P-MDM-09, 0.20.0), `/mdm/servicios` con su alta y su ficha (UI-MDM-003, D-058), `/mdm/categorias-de-servicio` y `/mdm/unidades-de-medida` (P-SRV-04 y P-SRV-05, UI-MDM-003 §6), `/mdm/afectaciones-igv` y `/mdm/detracciones` (P-SRV-06 y P-SRV-07, UI-MDM-003 §7), `/mdm/tipos-de-operacion` con su pestaña `/regimenes` (P-CEX-01 y P-CEX-02), `/mdm/contenedores/tipos|tamanos|tecnologias` (P-CEX-03; sin pestaña o con una desconocida, a «Tipos»), `/mdm/clases-imo/categorias|imo` (API-MDM-005 0.6.0; sin pestaña o con una desconocida, a «Categorías»), `/mdm/tipos-de-carga/productos|embarques` (API-MDM-005 0.7.0, propuesta; sin pestaña o con una desconocida, a «Tipos de producto»), `/mdm/geografia` con su ficha de lugar, `/sucesiones` y `/zonas-postales`, `/mdm/puertos` con su ficha por UN/LOCODE y sus importaciones (P-CEX-05 a P-CEX-08), `/mdm/puertos-instituciones` (PROP-MDM-008 §6), `/mdm/naves` y `/mdm/productos` (API-MDM-005 0.8.0, PROP-MDM-009 §9.1), y `/mdm/inquilinos` con la ficha del Tenant y su pestaña `/sedes` (API-MDM-001 1.0.0). Una dirección desconocida dentro de MDM es el 404 de MDM; también `/mdm/paquetes`, retirada el 2026-11-04 (el servicio
 * integral es un booleano del servicio): no redirige, porque ninguna pantalla la sustituye.
 */
export function MdmRoutes() {
  return (
    <Routes>
      <Route index element={<MdmHome />} />
      <Route path="organizaciones/*" element={<FormerOrganizationsRedirect />} />
      <Route element={<AreaGuard />}>
        {/* Socios de negocio, sus catálogos, sitios, puertos y Geografía: con `mdm-api` detrás, leen y escriben en ella (D-074, D-077, D-079). */}
        <Route element={<PartyArea />}>
          <Route path="socios-de-negocio" element={<OrganizationsPage />} />
          <Route path="socios-de-negocio/nuevo" element={<NewOrganizationPage />} />
          <Route path="socios-de-negocio/:partyId" element={<PartyPage />} />
          <Route path="socios-de-negocio/:partyId/:section" element={<PartySectionRedirect />} />
          <Route path="sitios" element={<LocationsPage />} />
          {/* «Inquilinos»: con `mdm-api`, los tenants reales en solo lectura (D-082); sin ella, el listado y la ficha del simulador (API-MDM-001 1.0.0), con la pestaña «Sedes» en la dirección. */}
          <Route path="inquilinos" element={<TenantsScreen />} />
          <Route path="inquilinos/:tenantId/:tab?" element={<TenantScreen />} />
          <Route path="tipos-de-rol" element={<RoleTypesPage />} />
          <Route path="tipos-de-documento" element={<IdentifierSchemesPage />} />
          <Route path="puertos" element={<PortsPage />} />
          <Route path="puertos/importaciones" element={<PortImportsPage />} />
          <Route path="puertos/importaciones/:importId" element={<PortImportReviewPage />} />
          <Route path="puertos/:unLocode" element={<PortDetailPage />} />
          <Route path="geografia" element={<GeographyPage />} />
          <Route path="geografia/paises/:countryCode" element={<CountryDetailPage />} />
          <Route path="geografia/lugares/:placeId" element={<PlaceDetailPage />} />
          <Route path="geografia/sucesiones" element={<SuccessionsPage />} />
          <Route path="geografia/sucesiones/:successionId" element={<SuccessionReviewPage />} />
          <Route path="geografia/zonas-postales" element={<PostalZonesPage />} />
        </Route>
        <Route path="configuracion" element={<ConfigurationHome />} />
        {ConfigurationPage !== null && <Route path="configuracion/comunicacion" element={<ConfigurationPage />} />}
        {ConnectionsPage !== null && <Route path="configuracion/conexiones" element={<ConnectionsPage />} />}
        <Route path="sistemas-externos" element={<ExternalSystemsPage />} />
        <Route path="tipos-de-relacion" element={<RelationshipKindsPage />} />
        <Route path="tipos-de-contacto" element={<ContactTypesPage />} />
        <Route path="unidades-de-negocio" element={<BusinessUnitsPage />} />
        <Route path="servicios" element={<ServicesPage />} />
        <Route path="servicios/nuevo" element={<NewServicePage />} />
        <Route path="servicios/:serviceId" element={<ServicePage />} />
        <Route path="servicios/:serviceId/:tab" element={<ServicePage />} />
        <Route path="categorias-de-servicio" element={<ServiceCategoriesPage />} />
        <Route path="unidades-de-medida" element={<UnitsOfMeasurePage />} />
        <Route path="configuracion-regional" element={<CountrySettingsPage />} />
        <Route path="monedas" element={<CurrenciesPage />} />
        <Route path="afectaciones-igv" element={<TaxAffectationTypesPage />} />
        <Route path="detracciones" element={<DetractionCodesPage />} />
        {/* Una sola ruta con la pestaña opcional: cambiar de pestaña no vuelve a montar la pantalla ni pierde el foco. */}
        <Route path="tipos-de-operacion/:tab?" element={<OperationTypesPage />} />
        <Route path="contenedores/:tab?" element={<ContainersPage />} />
        <Route path="clases-imo/:tab?" element={<DangerousGoodsPage />} />
        <Route path="tipos-de-carga/:tab?" element={<CargoTypesPage />} />
        {/* «Naves» y «Productos» (API-MDM-005 0.8.0 §3.12 y §3.13, PROP-MDM-009 §9.1): lista que abre vacía y filtra. */}
        <Route path="naves" element={<VesselsPage />} />
        <Route path="productos" element={<ProductsPage />} />
        {/* P-GEO-14 y P-GEO-15 (UX-MDM-002 §5.13 y §5.14): catálogos de esquemas de código y fuentes, con su ficha. */}
        <Route path="geografia/esquemas-de-codigo" element={<CodeSchemesPage />} />
        <Route path="geografia/esquemas-de-codigo/:schemeCode" element={<CodeSchemeDetailPage />} />
        <Route path="geografia/fuentes" element={<SourcesPage />} />
        <Route path="geografia/fuentes/:sourceCode" element={<SourceDetailPage />} />
        {/* «Puertos e instituciones» (PROP-MDM-008 §6): asociaciones puerto ↔ institución portuaria. */}
        <Route path="puertos-instituciones" element={<PortInstitutionsPage />} />
      </Route>
      <Route path="*" element={<NotFound message={ROUTES_TEXTS.notFound} />} />
    </Routes>
  );
}
