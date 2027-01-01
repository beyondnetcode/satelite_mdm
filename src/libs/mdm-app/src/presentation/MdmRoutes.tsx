import { lazy, use, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router';
import { MdmLegacyAddressContext } from '../application/legacy-address-report.ts';
import { useInPartyApiArea, useServesTenants } from '../application/party-api.ts';
import { useMdmSession } from '../application/session-context.ts';
import { NoAccess } from './common/NoAccess.tsx';
import { NotFound } from './common/NotFound.tsx';
import { localized } from '@suite/ui';
import { PartyArea } from './PartyArea.tsx';
import { LEGACY_AREAS, currentAddress } from './legacy-addresses.ts';
import { canOpen, configurationHomePath, mdmHomePath } from './mdm-access.ts';
import { ORGANIZATIONS_PATH, organizationPath } from './mdm-roots.ts';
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
const SuiteTenantsPage = lazy(() => import('./features/suite-tenants/SuiteTenantsPage.tsx').then((m) => ({ default: m.SuiteTenantsPage })));
const SuiteTenantPage = lazy(() => import('./features/suite-tenants/SuiteTenantPage.tsx').then((m) => ({ default: m.SuiteTenantPage })));

/**
 * `/business-partners/{id}/roles` lleva a la sección de la ficha, que vive en `?section=` (como en Servicios, donde la
 * pestaña va en la ruta); una sección que no existe es el 404 de MDM.
 */
function PartySectionRedirect() {
  const { partyId, section } = useParams();
  if (partyId === undefined || !isPartySection(section)) return <NotFound message={ROUTES_TEXTS.notFound} />;
  return <Navigate to={`${organizationPath(partyId)}?section=${section}`} replace />;
}

/**
 * Guarda por área (`mdm-access.ts`): una dirección de un área que el rol no lee no monta su pantalla (ni consulta nada) y dice
 * que no tiene acceso (`SERVICE_OWNER` de `permissions.ts`). «Socios de negocio» es además la entrada de MDM desde el inicio de
 * la suite (`SUITE_CATALOG`): quien no lee partes llega a su pantalla de inicio, no a «Sin acceso».
 */
function AreaGuard() {
  const session = useMdmSession();
  const servesTenants = useServesTenants();
  const { pathname } = useLocation();
  if (canOpen(pathname, session.can)) return <Outlet />;
  if (pathname === ORGANIZATIONS_PATH || pathname === `${ORGANIZATIONS_PATH}/`) return <Navigate to={mdmHomePath(session.can, servesTenants)} replace />;
  return <NoAccess />;
}

/** «Inquilinos» solo existe con `mdm-api` detrás (D-084): sin ella, su dirección es el 404 de MDM. */
function TenantsScreen() {
  return useInPartyApiArea() ? <SuiteTenantsPage /> : <NotFound message={ROUTES_TEXTS.notFound} />;
}

function TenantScreen() {
  return useInPartyApiArea() ? <SuiteTenantPage /> : <NotFound message={ROUTES_TEXTS.notFound} />;
}

/** Las direcciones anteriores, en español (D-103): los enlaces guardados y los de otros sistemas siguen llegando, con su consulta. Cada uso se avisa, para retirarlas cuando no quede ninguno (D-105). */
function LegacyAddressRedirect({ area }: { readonly area: string }) {
  const { pathname, search, hash, key } = useLocation();
  const report = use(MdmLegacyAddressContext);
  const current = currentAddress({ pathname, search });
  const redirects = current !== null;
  useEffect(() => {
    if (redirects) report(area);
  }, [report, redirects, area, key]);
  return current === null ? <NotFound message={ROUTES_TEXTS.notFound} /> : <Navigate to={{ ...current, hash }} replace />;
}

/** `/mdm` lleva a la pantalla de inicio del rol (`mdmHomePath`). */
function MdmHome() {
  const session = useMdmSession();
  return <Navigate to={mdmHomePath(session.can, useServesTenants())} replace />;
}

/** `/mdm/settings` lleva a la primera sección de la configuración que la persona puede abrir (D-061). */
function ConfigurationHome() {
  const session = useMdmSession();
  const { search } = useLocation();
  const pathname = configurationHomePath(session.can);
  return pathname === null ? <NoAccess /> : <Navigate to={{ pathname, search }} replace />;
}

/**
 * Rutas de MDM, relativas a `/mdm` (D-026, SU-MDM-13): `/mdm/business-partners` (P-MDM-01),
 * `/mdm/business-partners/new` (P-MDM-03), `/mdm/business-partners/{id}` (P-MDM-02), `/mdm/role-types` (P-MDM-04,
 * D-046), `/mdm/external-systems` (P-MDM-05, G-564), `/mdm/document-types` (P-MDM-06, 0.7.0), `/mdm/relationship-types` (P-MDM-07, 0.21.0), `/mdm/contact-types` (P-MDM-09, 0.20.0), `/mdm/services` con su alta y su ficha (UI-MDM-003, D-058), `/mdm/service-categories` y `/mdm/units-of-measure` (P-SRV-04 y P-SRV-05, UI-MDM-003 §6), `/mdm/tax-affectation-types` y `/mdm/detraction-codes` (P-SRV-06 y P-SRV-07, UI-MDM-003 §7), `/mdm/operation-types` con su pestaña `/regimes` (P-CEX-01 y P-CEX-02), `/mdm/containers/types|sizes|technologies` (P-CEX-03; sin pestaña o con una desconocida, a «Tipos»), `/mdm/dangerous-goods/classes|divisions` (API-MDM-005 0.6.0; sin pestaña o con una desconocida, a «Categorías»), `/mdm/cargo-types/products|shipments` (API-MDM-005 0.7.0, propuesta; sin pestaña o con una desconocida, a «Tipos de producto»), `/mdm/geography` con su ficha de lugar, `/successions` y `/postal-zones`, `/mdm/ports` con su ficha por UN/LOCODE y sus importaciones (P-CEX-05 a P-CEX-08), `/mdm/port-institutions` (PROP-MDM-008 §6), `/mdm/vessels` y `/mdm/products` (API-MDM-005 0.8.0, PROP-MDM-009 §9.1), y `/mdm/tenants` con la ficha del tenant (D-082), solo con `mdm-api` detrás (D-084). Una dirección desconocida dentro de MDM es el 404 de MDM; también `/mdm/paquetes`, retirada el 2026-11-04 (el servicio
 * integral es un booleano del servicio): no redirige, porque ninguna pantalla la sustituye.
 */
export function MdmRoutes() {
  return (
    <Routes>
      <Route index element={<MdmHome />} />
      {LEGACY_AREAS.map((area) => (
        <Route key={area} path={`${area}/*`} element={<LegacyAddressRedirect area={area} />} />
      ))}
      <Route element={<AreaGuard />}>
        {/* Socios de negocio, sus catálogos, sitios, puertos, Geografía, lo regional de cada país, las unidades de medida y las categorías de servicio: con `mdm-api` detrás, leen y escriben en ella (D-074, D-077, D-079, D-102, D-109, D-110). */}
        <Route element={<PartyArea />}>
          <Route path="business-partners" element={<OrganizationsPage />} />
          <Route path="business-partners/new" element={<NewOrganizationPage />} />
          <Route path="business-partners/:partyId" element={<PartyPage />} />
          <Route path="business-partners/:partyId/:section" element={<PartySectionRedirect />} />
          <Route path="sites" element={<LocationsPage />} />
          {/* «Inquilinos»: con `mdm-api`, los tenants reales en solo lectura (D-082); sin ella, no existe (D-084). */}
          <Route path="tenants" element={<TenantsScreen />} />
          <Route path="tenants/:tenantId" element={<TenantScreen />} />
          <Route path="role-types" element={<RoleTypesPage />} />
          <Route path="document-types" element={<IdentifierSchemesPage />} />
          <Route path="external-systems" element={<ExternalSystemsPage />} />
          <Route path="ports" element={<PortsPage />} />
          <Route path="ports/imports" element={<PortImportsPage />} />
          <Route path="ports/imports/:importId" element={<PortImportReviewPage />} />
          <Route path="ports/:unLocode" element={<PortDetailPage />} />
          <Route path="geography" element={<GeographyPage />} />
          <Route path="geography/countries/:countryCode" element={<CountryDetailPage />} />
          <Route path="geography/places/:placeId" element={<PlaceDetailPage />} />
          <Route path="geography/successions" element={<SuccessionsPage />} />
          <Route path="geography/successions/:successionId" element={<SuccessionReviewPage />} />
          <Route path="geography/postal-zones" element={<PostalZonesPage />} />
          <Route path="regional-settings" element={<CountrySettingsPage />} />
          <Route path="currencies" element={<CurrenciesPage />} />
          {/* «Servicios» sigue en el simulador, con sus propias categorías y unidades de ejemplo (D-109, D-110, G-741). */}
          <Route path="service-categories" element={<ServiceCategoriesPage />} />
          <Route path="units-of-measure" element={<UnitsOfMeasurePage />} />
        </Route>
        <Route path="settings" element={<ConfigurationHome />} />
        {ConfigurationPage !== null && <Route path="settings/communication" element={<ConfigurationPage />} />}
        {ConnectionsPage !== null && <Route path="settings/connections" element={<ConnectionsPage />} />}
        <Route path="relationship-types" element={<RelationshipKindsPage />} />
        <Route path="contact-types" element={<ContactTypesPage />} />
        <Route path="business-units" element={<BusinessUnitsPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="services/new" element={<NewServicePage />} />
        <Route path="services/:serviceId" element={<ServicePage />} />
        <Route path="services/:serviceId/:tab" element={<ServicePage />} />
        <Route path="tax-affectation-types" element={<TaxAffectationTypesPage />} />
        <Route path="detraction-codes" element={<DetractionCodesPage />} />
        {/* Una sola ruta con la pestaña opcional: cambiar de pestaña no vuelve a montar la pantalla ni pierde el foco. */}
        <Route path="operation-types/:tab?" element={<OperationTypesPage />} />
        <Route path="containers/:tab?" element={<ContainersPage />} />
        <Route path="dangerous-goods/:tab?" element={<DangerousGoodsPage />} />
        <Route path="cargo-types/:tab?" element={<CargoTypesPage />} />
        {/* «Naves» y «Productos» (API-MDM-005 0.8.0 §3.12 y §3.13, PROP-MDM-009 §9.1): lista que abre vacía y filtra. */}
        <Route path="vessels" element={<VesselsPage />} />
        <Route path="products" element={<ProductsPage />} />
        {/* P-GEO-14 y P-GEO-15 (UX-MDM-002 §5.13 y §5.14): catálogos de esquemas de código y fuentes, con su ficha. */}
        <Route path="geography/code-schemes" element={<CodeSchemesPage />} />
        <Route path="geography/code-schemes/:schemeCode" element={<CodeSchemeDetailPage />} />
        <Route path="geography/sources" element={<SourcesPage />} />
        <Route path="geography/sources/:sourceCode" element={<SourceDetailPage />} />
        {/* «Puertos e instituciones» (PROP-MDM-008 §6): asociaciones puerto ↔ institución portuaria. */}
        <Route path="port-institutions" element={<PortInstitutionsPage />} />
      </Route>
      <Route path="*" element={<NotFound message={ROUTES_TEXTS.notFound} />} />
    </Routes>
  );
}
