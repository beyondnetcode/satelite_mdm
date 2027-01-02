namespace Mdm.Presentation.Security;

/// <summary>
/// Scope de UMS que concede cada operación (sección <c>Authorization:Scopes</c>). Por omisión, el que emite la spec
/// de MDM en UMS (D-116); provisional hasta que un ADR fije los permisos (G-668, G-314). Un valor vacío impide arrancar:
/// una política sin scope concedería la operación a cualquier portador del tenant.
/// </summary>
public sealed class AuthorizationScopeSettings
{
    public const string SectionName = "Authorization:Scopes";

    public string Read { get; set; } = string.Empty;

    public string Create { get; set; } = string.Empty;

    public string Update { get; set; } = string.Empty;

    public string Lifecycle { get; set; } = string.Empty;

    /// <summary>Las acciones sobre socios reservadas al responsable (D-140). Distinto de gestionar: lo recibe solo él.</summary>
    public string PartyApprove { get; set; } = string.Empty;

    /// <summary>Mantener los sistemas externos (D-106). Por omisión, el que UMS ya emite para «Catálogos».</summary>
    public string CatalogAdmin { get; set; } = string.Empty;

    /// <summary>Mantener las unidades de negocio y los roles de los tipos de relación (D-114). Por omisión, el que UMS ya emite para «Catálogos».</summary>
    public string PartyCatalogAdmin { get; set; } = string.Empty;

    public string GeographyRead { get; set; } = string.Empty;

    public string GeographyMaintain { get; set; } = string.Empty;

    /// <summary>Aprobar en Geografía (D-116). Distinto de mantener: lo recibe solo el responsable.</summary>
    public string GeographyApprove { get; set; } = string.Empty;

    public string RegionalRead { get; set; } = string.Empty;

    public string RegionalApprove { get; set; } = string.Empty;

    public string ServicesRead { get; set; } = string.Empty;

    /// <summary>Mantener los servicios (D-111).</summary>
    public string ServicesMaintain { get; set; } = string.Empty;

    /// <summary>Aprobar los servicios (D-111). Distinto de mantener: lo recibe solo el responsable (D-116), y aun así aprueba otra persona.</summary>
    public string ServicesApprove { get; set; } = string.Empty;

    /// <summary>Mantener las unidades de medida (D-109) y las categorías de servicio (D-110). Por omisión, el que UMS ya emite para «Servicios».</summary>
    public string ServiceCatalogAdmin { get; set; } = string.Empty;

    /// <summary>Mantener los tipos de afectación y los códigos de detracción (D-119). Por omisión, el que UMS ya emite para aprobar en «Servicios».</summary>
    public string TaxCatalogAdmin { get; set; } = string.Empty;

    /// <summary>Por omisión, el que UMS ya emite para «Inquilinos».</summary>
    public string TenantsRead { get; set; } = string.Empty;

    /// <summary>Volver a publicar eventos (D-096).</summary>
    public string EventsRepublish { get; set; } = string.Empty;

    /// <summary>Scopes que conceden la política, cualquiera de ellos; vacío si la política no exige scope.</summary>
    public IReadOnlyList<string> ScopesFor(string policy)
    {
        if (string.Equals(policy, MdmPolicies.ServiceLinkRead, StringComparison.Ordinal))
        {
            return [Read, ServicesRead];
        }

        return ByPolicy().TryGetValue(policy, out var scope) ? [scope] : [];
    }

    public bool IsValid() => ByPolicy().Values.All(s => !string.IsNullOrWhiteSpace(s) && !s.Contains(' ', StringComparison.Ordinal));

    private Dictionary<string, string> ByPolicy() => new(StringComparer.Ordinal)
    {
        [MdmPolicies.Read] = Read,
        [MdmPolicies.Create] = Create,
        [MdmPolicies.Update] = Update,
        [MdmPolicies.Lifecycle] = Lifecycle,
        [MdmPolicies.PartyApprove] = PartyApprove,
        [MdmPolicies.CatalogAdmin] = CatalogAdmin,
        [MdmPolicies.PartyCatalogAdmin] = PartyCatalogAdmin,
        [MdmPolicies.GeographyRead] = GeographyRead,
        [MdmPolicies.GeographyMaintain] = GeographyMaintain,
        [MdmPolicies.GeographyApprove] = GeographyApprove,
        [MdmPolicies.RegionalRead] = RegionalRead,
        [MdmPolicies.RegionalApprove] = RegionalApprove,
        [MdmPolicies.ServicesRead] = ServicesRead,
        [MdmPolicies.ServicesMaintain] = ServicesMaintain,
        [MdmPolicies.ServicesApprove] = ServicesApprove,
        [MdmPolicies.ServiceCatalogAdmin] = ServiceCatalogAdmin,
        [MdmPolicies.TaxCatalogAdmin] = TaxCatalogAdmin,
        [MdmPolicies.TenantsRead] = TenantsRead,
        [MdmPolicies.EventsRepublish] = EventsRepublish,
    };
}
