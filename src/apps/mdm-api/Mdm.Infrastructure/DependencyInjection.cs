using Mdm.Application.TenantErasures;
using Mdm.Infrastructure.TenantErasures;
using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Mdm.Application.BusinessUnits;
using Mdm.Application.Common;
using Mdm.Application.Geography;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Names;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Geography.Places;
using Mdm.Application.Geography.Successions;
using Mdm.Application.ExternalSystems.Abstractions;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.ExternalReferences;
using Mdm.Application.PartyRelationships;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.StateEvents;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.PartyRelationships;
using Mdm.Domain.Regional;
using Mdm.Domain.ServiceCategories;
using Mdm.Domain.Services;
using Mdm.Domain.TaxCatalogs;
using Mdm.Application.Services.Abstractions;
using Mdm.Domain.Units;
using Mdm.Infrastructure.Geocoding;
using Mdm.Infrastructure.Imports;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Successions;

namespace Mdm.Infrastructure;

/// <summary>Registro de la capa de infraestructura en el contenedor de DI.</summary>
public static class DependencyInjection
{
    /// <summary>Clave de la cadena de conexión en <c>ConnectionStrings</c>.</summary>
    public const string ConnectionStringName = "Mdm";

    /// <summary>
    /// Ensamblado con las migraciones de SQL Server (ADR-0229 §3.6). Se referencia por nombre:
    /// Infrastructure no depende del proyecto de migraciones, es él quien depende de ésta.
    /// </summary>
    public const string MigrationsAssembly = "Mdm.Infrastructure.Migrations.SqlServer";

    /// <summary>
    /// Registra el <c>DbContext</c>, la unidad de trabajo, los repositorios, los almacenes de lectura y la
    /// pista de auditoría. El <c>DbContext</c> necesita un <c>ITenantContext</c>, que registra la presentación.
    /// Falla de inmediato si falta <c>ConnectionStrings:Mdm</c>: no hay valor por omisión que pueda
    /// apuntar a una base equivocada. NO aplica migraciones (ver <see cref="MdmDatabaseMigrator"/>).
    /// </summary>
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(configuration);

        var connectionString = configuration.GetConnectionString(ConnectionStringName);
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                $"Falta la cadena de conexión 'ConnectionStrings:{ConnectionStringName}'.");
        }

        services.AddDbContext<MdmDbContext>(options => options.UseSqlServer(
            connectionString,
            sql =>
            {
                sql.MigrationsAssembly(MigrationsAssembly);
                // Historia de migraciones dentro del esquema mdm (MDM-001 D1).
                sql.MigrationsHistoryTable("__EFMigrationsHistory", MdmDbContext.Schema);
            })
            // ErasureQueries borra por tramos sin orden, a propósito: caen todas las filas. El aviso de cada consulta taparía los del propio borrado.
            .ConfigureWarnings(warnings => warnings.Log((CoreEventId.RowLimitingOperationWithoutOrderByWarning, LogLevel.Debug))));

        services.AddScoped<IUnitOfWork, SqlServerUnitOfWork>();
        services.AddScoped<IAuditTrail, SqlServerAuditTrail>();

        // Datos de la plataforma (D-069). Los repositorios confirman con la misma unidad de trabajo: comparten DbContext.
        services.AddScoped<IReferenceReadStore, ReferenceReadStore>();
        services.AddScoped<IPlaceReadStore, PlaceReadStore>();
        services.AddScoped<ITradeLocationReadStore, TradeLocationReadStore>();
        services.AddScoped<IGeoImportRepository, GeoImportRepository>();
        services.AddScoped<IGeoImportReadStore, GeoImportReadStore>();
        services.AddScoped<ISourceCatalog, SourceCatalog>();
        services.AddScoped<IPlaceNameRepository, PlaceNameRepository>();
        services.AddScoped<IGeoPlaceRepository, GeoPlaceRepository>();
        services.AddScoped<ISuccessionRepository, SuccessionRepository>();
        services.AddScoped<ISuccessionReadStore, SuccessionReadStore>();
        services.AddScoped<IPostalZoneRepository, PostalZoneRepository>();
        services.AddScoped<IPostalZoneReadStore, PostalZoneReadStore>();
        services.AddScoped<IAddressReadStore, AddressReadStore>();
        services.AddScoped<ICountrySettingsRepository, CountrySettingsRepository>();
        services.AddScoped<ICurrencyRepository, CurrencyRepository>();
        services.AddScoped<IUnitOfMeasureRepository, UnitOfMeasureRepository>();
        services.AddScoped<IServiceCategoryRepository, ServiceCategoryRepository>();
        services.AddScoped<ITaxCatalogRepository, TaxCatalogRepository>();
        services.AddScoped<IBusinessUnitRepository, BusinessUnitRepository>();
        services.AddScoped<IBusinessUnitReadStore, BusinessUnitReadStore>();
        services.AddScoped<IRelationshipKindRepository, RelationshipKindRepository>();
        services.AddScoped<IRelationshipKindImpactReadStore, RelationshipKindImpactReadStore>();
        services.AddTenantStores();
        services.AddScoped<ITenantTimeZoneReader, TenantTimeZoneReader>();
        services.TryAddSingleton(TimeProvider.System);

        // Proyección del tenant de SSM (D-033): lectura siempre; consumidor solo con TenantProjection:BootstrapServers.
        services.AddTenantProjection<MdmDbContext>(configuration);

        // Cuando SSM pide borrar los datos de un tenant, se apunta con el mismo DbContext del alcance que el consumidor; los borra un proceso de fondo (D-127).
        services.AddScoped<ITenantDataEraser, SqlServerTenantErasureOrder>();
        services.AddScoped<ITenantErasures, TenantErasureMonitor>();
        AddGeocoding(services, configuration);
        AddBackgroundWork(services, configuration);
        return services;
    }

    /// <summary>Sin región y clave no se llama a nadie (ADR-MDM-004 D7).</summary>
    private static void AddGeocoding(IServiceCollection services, IConfiguration configuration)
    {
        var options = configuration.GetSection(GeocodingOptions.Section).Get<GeocodingOptions>() ?? new GeocodingOptions();
        if (!options.Enabled)
        {
            services.AddSingleton<IGeocoder, DisabledGeocoder>();
            return;
        }

        // Fuera de la fábrica: una región mal escrita debe impedir el arranque.
        var client = AmazonGeocoder.CreateClient(options);
        services.AddSingleton<IGeocoder>(sp => new AmazonGeocoder(client, options, sp.GetRequiredService<ILogger<AmazonGeocoder>>()));
    }

    /// <summary>Las importaciones, las sucesiones y los borrados de un tenant se trabajan en toda réplica que no lo apague; los eventos, solo si hay un Kafka configurado (D-077).</summary>
    private static void AddBackgroundWork(IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton<GeoImportProcessor>();
        if ((configuration.GetSection(GeoImportOptions.Section).Get<GeoImportOptions>() ?? new GeoImportOptions()).WorkerEnabled)
        {
            services.AddHostedService<GeoImportWorker>();
        }

        services.AddSingleton<SuccessionProcessor>();
        if ((configuration.GetSection(SuccessionOptions.Section).Get<SuccessionOptions>() ?? new SuccessionOptions()).WorkerEnabled)
        {
            services.AddHostedService<SuccessionWorker>();
        }

        var erasures = configuration.GetSection(TenantErasureOptions.Section);
        services.Configure<TenantErasureOptions>(erasures);
        services.AddSingleton<TenantErasureSettings>();
        services.AddSingleton<TenantErasureProcessor>();
        if ((erasures.Get<TenantErasureOptions>() ?? new TenantErasureOptions()).WorkerEnabled)
        {
            services.AddHostedService<TenantErasureWorker>();
        }

        var kafka = configuration.GetSection(KafkaOptions.Section);
        services.Configure<KafkaOptions>(kafka);
        services.AddSingleton<IStateRepublisher, StateRepublisher>();
        services.AddScoped<IOutboxHealth, OutboxMonitor>();
        if ((kafka.Get<KafkaOptions>() ?? new KafkaOptions()).Enabled)
        {
            services.AddSingleton<IOutboxPublisher, KafkaOutboxPublisher>();
            services.AddSingleton<OutboxDispatcherSettings>();
            services.AddHostedService<OutboxDispatcher>();
        }
    }

    /// <summary>Repositorios y lecturas de lo que es de cada tenant.</summary>
    private static void AddTenantStores(this IServiceCollection services)
    {
        services.AddScoped<IServiceRepository, ServiceRepository>();
        services.AddScoped<IServiceReadStore, ServiceReadStore>();
        services.AddScoped<IUsageAssignmentReadStore, UsageAssignmentReadStore>();
        services.AddScoped<IPartyRepository, PartyRepository>();
        services.AddScoped<IPartyReadStore, PartyReadStore>();
        services.AddScoped<IFillingSiteReadStore, FillingSiteReadStore>();
        services.AddScoped<IBusinessUnitAssignmentReadStore, BusinessUnitAssignmentReadStore>();
        services.AddScoped<IPartyRelationshipRepository, PartyRelationshipRepository>();
        services.AddScoped<IPartyRelationshipReadStore, PartyRelationshipReadStore>();
        services.AddScoped<IExternalReferenceRepository, ExternalReferenceRepository>();
        services.AddScoped<IExternalReferenceReadStore, ExternalReferenceReadStore>();
        services.AddScoped<ITenantCompanyRepository, TenantCompanyRepository>();
        services.AddScoped<ITenantCompanyReadStore, TenantCompanyReadStore>();
        services.AddScoped<Mdm.Application.SuiteTenants.ISuiteTenantReadStore, SuiteTenantReadStore>();
        services.AddScoped<IExternalSystemRepository, ExternalSystemRepository>();
        services.AddScoped<IExternalSystemReadStore, ExternalSystemReadStore>();
        services.AddScoped<ILocationRepository, LocationRepository>();
        services.AddScoped<ILocationReadStore, LocationReadStore>();
    }
}
