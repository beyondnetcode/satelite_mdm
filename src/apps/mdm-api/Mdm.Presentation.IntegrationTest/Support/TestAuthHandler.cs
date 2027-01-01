using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// Esquema de autenticación de prueba para las pruebas de humo SIN Docker ni emisor JWT: autentica si
/// la petición trae <c>X-Test-Sub</c>. Por omisión el principal es del tenant A y tiene todos los scopes;
/// <c>X-Test-Tenant</c> y <c>X-Test-Scopes</c> (separados por espacios; vacío = ninguno) los sustituyen. El JWT real (firma RS256, emisor, audiencia) lo ejercen las pruebas
/// de integración con Testcontainers (T6), no estas.
/// </summary>
internal sealed class TestAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Test";
    public const string SubjectHeader = "X-Test-Sub";
    public const string TenantHeader = "X-Test-Tenant";
    public const string ScopesHeader = "X-Test-Scopes";
    public const string RoleHeader = "X-Test-Role";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(SubjectHeader, out var subject))
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        var claims = new List<Claim> { new("sub", subject.ToString()) };
        var tenant = Request.Headers.TryGetValue(TenantHeader, out var t) ? t.ToString() : TestJwtIssuer.TenantA.ToString();
        if (tenant.Length > 0)
        {
            claims.Add(new Claim("tenant_id", tenant));
        }

        var scopes = Request.Headers.TryGetValue(ScopesHeader, out var s)
            ? s.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries)
            : TestJwtIssuer.AllScopes;
        claims.AddRange(scopes.Select(scope => new Claim("scope", scope)));

        if (Request.Headers.TryGetValue(RoleHeader, out var role))
        {
            claims.Add(new Claim(ClaimTypes.Role, role.ToString()));
        }

        var identity = new ClaimsIdentity(claims, SchemeName);
        var ticket = new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName);
        return Task.FromResult(AuthenticateResult.Success(ticket));
    }
}
