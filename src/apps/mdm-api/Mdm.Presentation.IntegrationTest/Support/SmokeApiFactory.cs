using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Mdm.Application.Organization.Abstractions;
using Mdm.Application.Reference.Abstractions;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// Arranque de la API para las pruebas de humo: autenticación de prueba y almacén de lectura falso,
/// de modo que corren sin SQL Server ni Docker.
/// </summary>
public class SmokeApiFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<ITenantReadStore>();
            services.RemoveAll<Doukast.Tenancy.Projection.ITenantDirectory>();
            services.AddScoped<Doukast.Tenancy.Projection.ITenantDirectory, OperativeTenantDirectory>();
            services.AddScoped<ITenantReadStore, FakeTenantReadStore>();
            services.RemoveAll<IReferenceReadStore>();
            services.AddScoped<IReferenceReadStore, FakeReferenceReadStore>();
            services.AddAuthentication(options =>
                {
                    options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                    options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                })
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        });
    }
}
