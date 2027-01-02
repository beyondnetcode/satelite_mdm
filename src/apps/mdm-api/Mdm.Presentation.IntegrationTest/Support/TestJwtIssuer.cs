using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Tokens;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// Emisor de portadores RS256 de prueba con un par de claves efímero generado en el arranque
/// (ADR-0157 §6: ninguna clave versionada) y su JWKS estático. Lo comparten la fábrica sin base de datos
/// y la de SQL Server. Los claims imitan los que emite UMS (<c>JwtTokenService</c>): <c>tenant_id</c> GUID,
/// <c>tenant_code</c> informativo y un claim <c>scope</c> por permiso.
/// </summary>
public sealed class TestJwtIssuer : IDisposable
{
    public const string Issuer = "ums-api";
    public const string Audience = "mdm-api";
    public const string KeyId = "prueba-1";

    /// <summary>Tenant ficticio A: el de los portadores por omisión.</summary>
    public static readonly Guid TenantA = Guid.Parse("aaaaaaaa-1111-4111-8111-00000000000a");

    /// <summary>Tenant ficticio B: el adversario de las pruebas de aislamiento.</summary>
    public static readonly Guid TenantB = Guid.Parse("bbbbbbbb-2222-4222-8222-00000000000b");

    /// <summary>Tenant interno de la suite (<c>INTERNAL</c>): el único que cambia los datos de la plataforma (D-069).</summary>
    public static readonly Guid InternalTenant = Guid.Parse("cccccccc-3333-4333-8333-00000000000c");

    public const string ReadScope = "mdm_ver_organizaciones.view";
    public const string ManageScope = "mdm_gestionar_organizaciones.manage";
    public const string CreateScope = ManageScope;
    public const string UpdateScope = ManageScope;
    public const string LifecycleScope = ManageScope;
    public const string PartyApproveScope = "mdm_aprobar_organizaciones.approve";
    public const string GeographyReadScope = "mdm_ver_geografia.view";
    public const string GeographyMaintainScope = "mdm_gestionar_geografia.manage";
    public const string GeographyApproveScope = "mdm_aprobar_geografia.approve";
    public const string RegionalReadScope = "mdm_ver_configuracion_regional.view";
    public const string RegionalApproveScope = "mdm_gestionar_configuracion_regional.manage";
    public const string ServicesReadScope = "mdm_ver_servicios.view";
    public const string ServiceCatalogAdminScope = "mdm_gestionar_servicios.manage";
    public const string ServicesMaintainScope = ServiceCatalogAdminScope;
    public const string ServicesApproveScope = "mdm_aprobar_servicios.approve";
    public const string CatalogAdminScope = "mdm_gestionar_catalogos_de_partes.manage";
    public const string TenantsReadScope = "mdm_ver_inquilinos.view";

    /// <summary>Los scopes de <c>appsettings.json</c>: con todos, el portador puede todo dentro de su tenant.</summary>
    public static readonly string[] AllScopes =
    [
        ReadScope, ManageScope, PartyApproveScope, GeographyReadScope, GeographyMaintainScope, GeographyApproveScope,
        RegionalReadScope, RegionalApproveScope, ServicesReadScope, TenantsReadScope, CatalogAdminScope, ServiceCatalogAdminScope,
        ServicesApproveScope,
    ];

    private readonly RSA _rsa = RSA.Create(2048);

    /// <summary>Gestor de JWKS estático que sustituye al que descargaría el JWKS de UMS.</summary>
    public IConfigurationManager<JsonWebKeySet> CreateJwksManager()
    {
        var publicKey = JsonWebKeyConverter.ConvertFromRSASecurityKey(new RsaSecurityKey(_rsa.ExportParameters(false)) { KeyId = KeyId });
        publicKey.Use = "sig";
        publicKey.Alg = SecurityAlgorithms.RsaSha256;
        var jwks = new JsonWebKeySet();
        jwks.Keys.Add(publicKey);
        return new StaticConfigurationManager<JsonWebKeySet>(jwks);
    }

    /// <summary>Emite un portador firmado; los parámetros permiten fabricar tokens inválidos.</summary>
    public string IssueToken(string audience = Audience, string? keyId = KeyId, string subject = "usuario-de-prueba") =>
        Issue(new TokenSpec { Audience = audience, KeyId = keyId, Subject = subject });

    /// <summary>Emite un portador RS256 según la especificación (tenant, scopes, vigencia, emisor, <c>typ</c>).</summary>
    public string Issue(TokenSpec spec)
    {
        ArgumentNullException.ThrowIfNull(spec);
        var claims = new Dictionary<string, object> { ["sub"] = spec.Subject };
        if (spec.TenantClaim is not null)
        {
            claims["tenant_id"] = spec.TenantClaim;
            claims["tenant_code"] = "TENANT_DE_PRUEBA";
        }

        if (spec.Scopes.Count > 0)
        {
            claims["scope"] = spec.Scopes.ToArray();
        }

        var now = DateTime.UtcNow;
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = spec.Issuer,
            Audience = spec.Audience,
            Claims = claims,
            TokenType = spec.Type,
            SigningCredentials = new SigningCredentials(
                new RsaSecurityKey(_rsa) { KeyId = spec.KeyId }, SecurityAlgorithms.RsaSha256),
        };
        if (spec.ExpiresIn is { } lifetime)
        {
            descriptor.IssuedAt = now + lifetime - TimeSpan.FromMinutes(10);
            descriptor.NotBefore = descriptor.IssuedAt;
            descriptor.Expires = now + lifetime;
        }

        var handler = new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = spec.ExpiresIn is not null };
        return handler.CreateToken(descriptor);
    }

    /// <summary>
    /// Token HS256 firmado con la clave PÚBLICA RSA como secreto (confusión de algoritmo, RFC 8725 §2.1).
    /// </summary>
    public string IssueHs256WithPublicKey()
    {
        var secret = Encoding.UTF8.GetBytes(_rsa.ExportSubjectPublicKeyInfoPem());
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = Audience,
            Expires = DateTime.UtcNow.AddMinutes(5),
            Claims = new Dictionary<string, object> { ["sub"] = "atacante", ["tenant_id"] = TenantA.ToString(), ["scope"] = AllScopes },
            SigningCredentials = new SigningCredentials(new SymmetricSecurityKey(secret) { KeyId = KeyId }, SecurityAlgorithms.HmacSha256),
        };
        return new JsonWebTokenHandler().CreateToken(descriptor);
    }

    /// <summary>Token sin firma con <c>alg: none</c> (RFC 7519 §6), con un cuerpo por lo demás válido.</summary>
    public static string IssueUnsigned()
    {
        static string Segment(string json) => Base64UrlEncoder.Encode(json);
        var exp = DateTimeOffset.UtcNow.AddMinutes(5).ToUnixTimeSeconds();
        var header = Segment($$"""{"alg":"none","typ":"JWT","kid":"{{KeyId}}"}""");
        var payload = Segment($$"""{"iss":"{{Issuer}}","aud":"{{Audience}}","sub":"atacante","exp":{{exp}},"tenant_id":"{{TenantA}}","scope":["{{ReadScope}}"]}""");
        return $"{header}.{payload}.";
    }

    public void Dispose() => _rsa.Dispose();
}

/// <summary>Especificación de un portador de prueba. Por omisión: válido, del tenant A y con todos los scopes.</summary>
public sealed record TokenSpec
{
    public string Audience { get; init; } = TestJwtIssuer.Audience;

    public string Issuer { get; init; } = TestJwtIssuer.Issuer;

    public string? KeyId { get; init; } = TestJwtIssuer.KeyId;

    public string Subject { get; init; } = "usuario-de-prueba";

    /// <summary>Valor del claim <c>tenant_id</c>; <c>null</c> lo omite.</summary>
    public string? TenantClaim { get; init; } = TestJwtIssuer.TenantA.ToString();

    public IReadOnlyCollection<string> Scopes { get; init; } = TestJwtIssuer.AllScopes;

    /// <summary>Cabecera <c>typ</c>; <c>null</c> deja la de omisión de la biblioteca (<c>JWT</c>).</summary>
    public string? Type { get; init; }

    /// <summary>Vigencia relativa a ahora (negativa: expirado); <c>null</c> emite un token sin <c>exp</c>.</summary>
    public TimeSpan? ExpiresIn { get; init; } = TimeSpan.FromMinutes(5);
}
