using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Mdm.Application.BusinessUnits;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Names;
using Mdm.Application.Geography.Places;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Geography.Successions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.ExternalReferences;
using Mdm.Application.PartyRelationships;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Services.Abstractions;
using Mdm.Domain.PartyRelationships;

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
        // Sin base de datos no hay importaciones que trabajar.
        builder.UseSetting("GeoImports:WorkerEnabled", "false");
        builder.UseSetting("GeoSuccessions:WorkerEnabled", "false");
        builder.UseSetting("TenantErasures:WorkerEnabled", "false");
        // Una clase de pruebas comparte sujeto y tenant: el cupo de producción la cortaría con 429.
        builder.UseSetting("HttpHardening:PermitsPerMinute", "100000");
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
            services.RemoveAll<IBusinessUnitReadStore>();
            services.AddScoped<IBusinessUnitReadStore, FakePartyLinks>();
            services.RemoveAll<IExternalReferenceReadStore>();
            services.AddScoped<IExternalReferenceReadStore, FakePartyLinks>();
            services.RemoveAll<IFillingSiteReadStore>();
            services.AddScoped<IFillingSiteReadStore, FakePartyLinks>();
            services.RemoveAll<IBusinessUnitAssignmentReadStore>();
            services.AddScoped<IBusinessUnitAssignmentReadStore, FakePartyLinks>();
            services.RemoveAll<IPartyRelationshipReadStore>();
            services.AddScoped<IPartyRelationshipReadStore, FakePartyLinks>();
            services.RemoveAll<IRelationshipKindRepository>();
            services.AddScoped<IRelationshipKindRepository, FakePartyLinks>();
            services.RemoveAll<IRelationshipKindImpactReadStore>();
            services.AddScoped<IRelationshipKindImpactReadStore, FakePartyLinks>();
            services.RemoveAll<IReferenceReadStore>();
            services.AddScoped<IReferenceReadStore, FakeReferenceReadStore>();
            services.RemoveAll<IServiceReadStore>();
            services.AddScoped<IServiceReadStore, FakeServiceReadStore>();
            services.RemoveAll<IUsageAssignmentReadStore>();
            services.AddScoped<IUsageAssignmentReadStore, FakeServiceReadStore>();
            services.RemoveAll<IPlaceReadStore>();
            services.AddScoped<IPlaceReadStore, FakePlaceReadStore>();
            services.RemoveAll<ITradeLocationReadStore>();
            services.AddScoped<ITradeLocationReadStore, FakeGeoImports>();
            services.RemoveAll<IGeoImportReadStore>();
            services.AddScoped<IGeoImportReadStore, FakeGeoImports>();
            services.RemoveAll<IGeoImportRepository>();
            services.AddScoped<IGeoImportRepository, FakeGeoImports>();
            services.RemoveAll<ISuccessionReadStore>();
            services.AddScoped<ISuccessionReadStore, FakeGeoChanges>();
            services.RemoveAll<ISuccessionRepository>();
            services.AddScoped<ISuccessionRepository, FakeGeoChanges>();
            services.RemoveAll<IPostalZoneReadStore>();
            services.AddScoped<IPostalZoneReadStore, FakeGeoChanges>();
            services.RemoveAll<IPostalZoneRepository>();
            services.AddScoped<IPostalZoneRepository, FakeGeoChanges>();
            services.RemoveAll<IPlaceNameRepository>();
            services.AddScoped<IPlaceNameRepository, FakeGeoChanges>();
            services.RemoveAll<IGeoPlaceRepository>();
            services.AddScoped<IGeoPlaceRepository, FakeGeoChanges>();
            services.AddScoped<IAddressReadStore, FakeAddressReadStore>();
            services.AddAuthentication(options =>
                {
                    options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                    options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                })
                .AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        });
    }
}
