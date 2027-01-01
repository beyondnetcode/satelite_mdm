using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Tokens;
using Mdm.Application.Common;

namespace Mdm.Presentation.Security;

/// <summary>
/// Autenticación del portador RS256 de UMS (ADR-0157, ADR-0230), tenant del portador (ADR-0010) y
/// políticas de autorización por operación (MDM-SEC-02).
/// </summary>
public static class AuthenticationExtensions
{
    /// <summary>
    /// Registra JwtBearer contra el JWKS configurado. Todo endpoint que no declare lo contrario exige usuario
    /// autenticado con un <c>tenant_id</c> válido (<c>FallbackPolicy</c>); los del maestro exigen además el
    /// scope de su operación (<see cref="MdmPolicies"/>). El mapa de scopes es el que emite UMS (D-116).
    /// El gestor del JWKS se registra con <c>TryAdd</c>: una prueba puede sustituirlo.
    /// </summary>
    public static IServiceCollection AddMdmAuthentication(this IServiceCollection services, IHostEnvironment environment)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(environment);

        services.AddOptions<AuthenticationSettings>()
            .BindConfiguration(AuthenticationSettings.SectionName)
            .Validate(s => s.Validate() is null, "Configuración de autenticación inválida; ver 'Authentication:*'.")
            .ValidateOnStart();

        services.TryAddSingleton<IConfigurationManager<JsonWebKeySet>>(sp => CreateJwksManager(
            sp.GetRequiredService<IOptions<AuthenticationSettings>>().Value.Jwks,
            environment.IsDevelopment()));
        services.TryAddSingleton<JwksSigningKeyResolver>();
        services.AddSingleton<IConfigureOptions<JwtBearerOptions>, JwtBearerOptionsSetup>();

        services.AddHostedService<JwksWarmupService>();

        services.AddOptions<AuthorizationScopeSettings>()
            .BindConfiguration(AuthorizationScopeSettings.SectionName)
            .Validate(s => s.IsValid(), "Falta el scope de alguna operación en 'Authorization:Scopes:*'.")
            .ValidateOnStart();
        services.AddSingleton<ApprovalScopeWatch>();
        services.AddSingleton<IAuthorizationHandler, TenantScopeAuthorizationHandler>();
        services.AddScoped<IAuthorizationHandler, InternalTenantAuthorizationHandler>();
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, SecurityEventsAuthorizationResultHandler>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
        var authorization = services.AddAuthorizationBuilder()
            .SetFallbackPolicy(PolicyFor(MdmPolicies.Tenant));
        foreach (var policy in MdmPolicies.All)
        {
            authorization.AddPolicy(policy, PolicyFor(policy));
        }

        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUser, HttpContextCurrentUser>();
        services.AddScoped<Mdm.Application.Services.Abstractions.IServiceApprovalAccess, HttpContextServiceApprovalAccess>();
        services.AddScoped<ITenantContext, HttpContextTenantContext>();
        return services;
    }

    private static AuthorizationPolicy PolicyFor(string policy)
    {
        var builder = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .AddRequirements(new TenantScopeRequirement(policy));
        if (MdmPolicies.InternalOnly.Contains(policy))
        {
            builder.AddRequirements(new InternalTenantRequirement());
        }

        return builder.Build();
    }

    private static ConfigurationManager<JsonWebKeySet> CreateJwksManager(JwksSettings settings, bool allowHttp) =>
        new(settings.Url, new JwksConfigurationRetriever(), new HttpDocumentRetriever { RequireHttps = !allowHttp })
        {
            AutomaticRefreshInterval = TimeSpan.FromMinutes(settings.CacheMinutes),
            RefreshInterval = TimeSpan.FromMinutes(settings.MinRefreshMinutes),
        };
}
