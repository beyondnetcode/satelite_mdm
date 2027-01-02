using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Mdm.Application.Parties.Abstractions;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Tokens;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// API con la validación JWT REAL (RS256, emisor, audiencia, <c>kid</c>) contra un JWKS estático con un par de
/// claves efímero generado en el arranque (ADR-0157 §6: ninguna clave versionada). Almacén de lectura falso:
/// sin base de datos.
/// </summary>
public sealed class JwtApiFactory : WebApplicationFactory<Program>
{
    public const string Issuer = TestJwtIssuer.Issuer;
    public const string Audience = TestJwtIssuer.Audience;
    public const string KeyId = TestJwtIssuer.KeyId;

    private readonly TestJwtIssuer _issuer = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        // Sin base de datos no hay importaciones que trabajar.
        builder.UseSetting("GeoImports:WorkerEnabled", "false");
        builder.UseSetting("GeoSuccessions:WorkerEnabled", "false");
        builder.UseSetting("TenantErasures:WorkerEnabled", "false");
        builder.ConfigureTestServices(services =>
        {
            // Sin base de datos nadie eligió zona horaria: vale el día de la plataforma.
            services.RemoveAll<Mdm.Application.Common.ITenantTimeZoneReader>();
            services.AddSingleton<Mdm.Application.Common.ITenantTimeZoneReader, PlatformTimeZone>();
            services.RemoveAll<IPartyReadStore>();
            services.RemoveAll<Doukast.Tenancy.Projection.ITenantDirectory>();
            services.AddScoped<Doukast.Tenancy.Projection.ITenantDirectory, OperativeTenantDirectory>();
            services.RemoveAll<Mdm.Application.TenantErasures.ITenantErasures>();
            services.AddSingleton<Mdm.Application.TenantErasures.ITenantErasures, NoTenantErasures>();
            services.AddScoped<IPartyReadStore, FakePartyReadStore>();
            services.RemoveAll<IConfigurationManager<JsonWebKeySet>>();
            services.AddSingleton(_issuer.CreateJwksManager());
        });
    }

    /// <summary>Emite un portador firmado con la clave de prueba; los parámetros permiten fabricar tokens inválidos.</summary>
    public string IssueToken(string audience = Audience, string? keyId = KeyId, string subject = "usuario-de-prueba") =>
        _issuer.IssueToken(audience, keyId, subject);

    /// <summary>Emite un portador a medida (tenant, scopes, vigencia, emisor, <c>typ</c>).</summary>
    public string Issue(TokenSpec spec) => _issuer.Issue(spec);

    /// <summary>Token HS256 firmado con la clave pública (confusión de algoritmo).</summary>
    public string IssueHs256WithPublicKey() => _issuer.IssueHs256WithPublicKey();

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _issuer.Dispose();
        }

        base.Dispose(disposing);
    }
}
