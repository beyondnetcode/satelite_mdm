namespace Mdm.Presentation.Security;

/// <summary>
/// Políticas de autorización por operación (MDM-SEC-02). Cada una exige un tenant válido en el portador
/// y el scope de UMS que <c>Authorization:Scopes</c> asigna a la operación. Los nombres de los scopes
/// están sin decidir por ADR (G-668): por eso viven en configuración y no en el código.
/// </summary>
public static class MdmPolicies
{
    /// <summary>Política por defecto: autenticado y con tenant. Sin scope: solo para lo que no lee datos.</summary>
    public const string Tenant = "mdm.tenant";

    /// <summary>Listar y leer socios de negocio, sus sedes, las ubicaciones y los sistemas externos.</summary>
    public const string Read = "mdm.organizacion.leer";

    /// <summary>Dar de alta un socio de negocio o una ubicación.</summary>
    public const string Create = "mdm.organizacion.crear";

    /// <summary>Modificar un socio o una ubicación, y dar de alta y modificar las sedes de un socio.</summary>
    public const string Update = "mdm.organizacion.modificar";

    /// <summary>Desactivar y reactivar sedes y ubicaciones; desactivar, reactivar y cerrar lugares de llenado.</summary>
    public const string Lifecycle = "mdm.organizacion.ciclo-vida";

    /// <summary>
    /// Lo que se reserva al responsable (D-140): suspender, activar y archivar socios, vencer identificadores, terminar roles y cerrar sedes
    /// (<c>party.approve</c> de API-MDM-002).
    /// </summary>
    public const string PartyApprove = "mdm.organizacion.aprobar";

    /// <summary>Mantener los catálogos de socios que son del tenant: hoy, los sistemas externos (<c>party.catalog_admin</c> de API-MDM-002).</summary>
    public const string CatalogAdmin = "mdm.catalogos.administrar";

    /// <summary>
    /// Mantener los catálogos de socios que son de la plataforma: unidades de negocio y roles de los tipos de relación (D-114). Es el mismo
    /// <c>party.catalog_admin</c>, pero cambia datos de todos los tenants: también exige ser el tenant interno.
    /// </summary>
    public const string PartyCatalogAdmin = "mdm.catalogos.administrar-plataforma";

    /// <summary>Leer países (<c>geo.read</c> de API-MDM-003).</summary>
    public const string GeographyRead = "mdm.geografia.leer";

    /// <summary>Subir archivos de fuentes oficiales (<c>geo.maintain</c>). Los lugares son de la plataforma: además exige ser el tenant interno (D-069).</summary>
    public const string GeographyMaintain = "mdm.geografia.mantener";

    /// <summary>Decidir, aprobar o rechazar una importación (<c>geo.approve</c>). También exige ser el tenant interno.</summary>
    public const string GeographyApprove = "mdm.geografia.aprobar";

    /// <summary>Leer la configuración regional por país y las monedas (<c>regional.read</c> de API-MDM-006, D-070).</summary>
    public const string RegionalRead = "mdm.regional.leer";

    /// <summary>
    /// Cambiar la configuración regional de un país (<c>regional.approve</c>). Es de la plataforma y afecta a todos los
    /// tenants: además del scope exige ser el tenant interno (D-069, <see cref="InternalTenantRequirement"/>).
    /// </summary>
    public const string RegionalApprove = "mdm.regional.aprobar";

    /// <summary>Leer los servicios y sus catálogos (<c>service.read</c> de API-MDM-004).</summary>
    public const string ServicesRead = "mdm.servicios.leer";

    /// <summary>Dar de alta y editar servicios, y pedir o retirar su activación (<c>service.maintain</c>, D-111).</summary>
    public const string ServicesMaintain = "mdm.servicios.mantener";

    /// <summary>
    /// Aprobar o rechazar la activación, bloquear y descontinuar servicios, y cambiarlos tras la primera activación (<c>service.approve</c>, D-111).
    /// </summary>
    public const string ServicesApprove = "mdm.servicios.aprobar";

    /// <summary>Mantener las unidades de medida y las categorías de servicio (<c>service.catalog_admin</c>, D-109 y D-110). Son de la plataforma: también exige ser el tenant interno.</summary>
    public const string ServiceCatalogAdmin = "mdm.servicios.administrar-catalogos";

    /// <summary>
    /// Mantener los tipos de afectación y los códigos de detracción (D-119). Es el mismo <c>service.approve</c>, pero cambia datos de todos los
    /// tenants: también exige ser el tenant interno, y por eso no es <see cref="ServicesApprove"/>, con el que un cliente aprueba los suyos.
    /// </summary>
    public const string TaxCatalogAdmin = "mdm.servicios.administrar-tributos";

    /// <summary>
    /// Leer lo que se elige al vincular o asociar un servicio: los sistemas externos (C-09), las unidades de negocio (C-27) y las empresas que las
    /// operan (BU-06). Basta ver organizaciones o ver servicios (D-133). Solo para esos <c>GET</c>.
    /// </summary>
    public const string ServiceLinkRead = "mdm.servicios.leer-vinculables";

    /// <summary>Leer los tenants de la suite (<c>tenant.read</c>, D-082). Cuáles ve cada uno lo decide su tipo, no el scope.</summary>
    public const string TenantsRead = "mdm.inquilinos.leer";

    /// <summary>
    /// Volver a publicar el estado de los lugares o de las ubicaciones de cualquier tenant (D-096). Solo el tenant interno; por omisión, con el
    /// scope de aprobar en Geografía.
    /// </summary>
    public const string EventsRepublish = "mdm.eventos.republicar";

    /// <summary>Todas las políticas que se registran.</summary>
    internal static readonly string[] All =
    [
        Tenant, Read, Create, Update, Lifecycle, PartyApprove, CatalogAdmin, PartyCatalogAdmin, GeographyRead, GeographyMaintain, GeographyApprove, RegionalRead, RegionalApprove,
        ServicesRead, ServicesMaintain, ServicesApprove, ServiceCatalogAdmin, TaxCatalogAdmin, ServiceLinkRead, TenantsRead, EventsRepublish,
    ];

    /// <summary>Las que cambian datos de la plataforma o alcanzan a todos los tenants: el scope no basta, hay que ser el tenant interno (D-069).</summary>
    internal static readonly string[] InternalOnly =
        [PartyCatalogAdmin, GeographyMaintain, GeographyApprove, RegionalApprove, ServiceCatalogAdmin, TaxCatalogAdmin, EventsRepublish];
}
