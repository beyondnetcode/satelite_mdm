namespace Mdm.Presentation.Security;

/// <summary>Claims del portador que la API lee, con el nombre con que los emite UMS (<c>JwtTokenService</c>).</summary>
public static class CurrentUserClaims
{
    /// <summary>Sujeto autenticado (RFC 7519 §4.1.2): el identificador del actor.</summary>
    public const string Subject = "sub";

    /// <summary>
    /// Tenant de la suite (GUID) que UMS firma en el portador de login y de grafo. Es la única fuente del
    /// tenant (ADR-0010 §3); <c>tenant_code</c> es informativo y no se usa para autorizar.
    /// </summary>
    public const string TenantId = "tenant_id";

    /// <summary>Permisos del grafo de UMS, en minúsculas y con forma <c>recurso.acción</c>; un claim por scope.</summary>
    public const string Scope = "scope";

    /// <summary>Código del rol en UMS. Solo para avisar de un despliegue a medias (D-116): nunca autoriza.</summary>
    public const string Role = System.Security.Claims.ClaimTypes.Role;

    /// <summary>El <c>tenant_id</c> del principal, si es un GUID no vacío; si no, <c>null</c> (falla cerrado).</summary>
    public static Guid? TenantOf(System.Security.Claims.ClaimsPrincipal? user)
    {
        if (user?.Identity?.IsAuthenticated != true)
        {
            return null;
        }

        var values = user.FindAll(TenantId).Select(c => c.Value).Distinct(StringComparer.Ordinal).ToList();

        // Dos tenants distintos en el mismo portador es ambiguo: no se elige ninguno.
        return values.Count == 1 && Guid.TryParse(values[0], out var id) && id != Guid.Empty ? id : null;
    }

    /// <summary>
    /// Scopes del principal. Admite un claim por scope (lo que emite UMS) y la forma RFC 8693 de una sola
    /// cadena separada por espacios; se comparan sin distinguir mayúsculas.
    /// </summary>
    public static IReadOnlySet<string> ScopesOf(System.Security.Claims.ClaimsPrincipal? user) =>
        user is null
            ? new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            : user.FindAll(Scope)
                .SelectMany(c => c.Value.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
}
