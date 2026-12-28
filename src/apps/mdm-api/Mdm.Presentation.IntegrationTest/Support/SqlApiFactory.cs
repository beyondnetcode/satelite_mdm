using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Mdm.Application.Locations.Abstractions;
using Mdm.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Tokens;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// API completa: almacén de lectura y repositorio REALES contra SQL Server, y validación JWT real contra el
/// JWKS estático del emisor de prueba. Solo se sustituyen la cadena de conexión y el gestor del JWKS.
/// </summary>
public sealed class SqlApiFactory(string connectionString, TestJwtIssuer issuer) : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
            new Dictionary<string, string?>
            {
                ["ConnectionStrings:Mdm"] = connectionString,
                // Toda la colección E2E comparte sujeto y tenant: el cupo de producción la cortaría con 429.
                ["HttpHardening:PermitsPerMinute"] = "100000",
                ["HttpHardening:CreatePermitsPerMinute"] = "100000",
                ["HttpHardening:GeocodePermitsPerMinute"] = "100000",
            }));
        builder.ConfigureTestServices(services =>
        {
            // La configuración de la fábrica llega después de que Program.cs la lea (hospedaje mínimo):
            // AddInfrastructure ya registró la cadena de appsettings.Development.json (riesgo de G-328). Se
            // reemplaza el registro del DbContext para que apunte, sin duda, al contenedor.
            services.RemoveAll<IDbContextOptionsConfiguration<MdmDbContext>>();
            services.RemoveAll<DbContextOptions<MdmDbContext>>();
            services.AddDbContext<MdmDbContext>(options => options.UseSqlServer(connectionString, sql =>
            {
                sql.MigrationsAssembly(DependencyInjection.MigrationsAssembly);
                sql.MigrationsHistoryTable("__EFMigrationsHistory", MdmDbContext.Schema);
            }));

            services.RemoveAll<IGeocoder>();
            services.AddSingleton<IGeocoder>(FakeGeocodingServer.CreateGeocoder());

            services.RemoveAll<IConfigurationManager<JsonWebKeySet>>();
            services.AddSingleton(issuer.CreateJwksManager());
        });
    }
}
