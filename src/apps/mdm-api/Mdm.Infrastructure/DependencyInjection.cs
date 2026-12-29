using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Mdm.Application.Common;
using Mdm.Application.Geography;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Names;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Geography.Successions;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Organization.Abstractions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Reference.Abstractions;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Domain.Regional;
using Mdm.Domain.Organization.Tenant;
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
    /// Registra el <c>DbContext</c>, el repositorio con su unidad de trabajo, el almacén de lectura y la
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
            }));

        // Repositorio y unidad de trabajo son la misma instancia por alcance (MarkAsPersisted).
        services.AddScoped<SqlServerTenantRepository>();
        services.AddScoped<ITenantRepository>(sp => sp.GetRequiredService<SqlServerTenantRepository>());
        services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<SqlServerTenantRepository>());
        services.AddScoped<ITenantReadStore, TenantReadStore>();
        services.AddScoped<IAuditTrail, SqlServerAuditTrail>();

        // Datos de la plataforma (D-069). El repositorio confirma con la misma unidad de trabajo: comparten DbContext.
        services.AddScoped<IReferenceReadStore, ReferenceReadStore>();
        services.AddScoped<IPlaceReadStore, PlaceReadStore>();
        services.AddScoped<ITradeLocationReadStore, TradeLocationReadStore>();
        services.AddScoped<IGeoImportRepository, GeoImportRepository>();
        services.AddScoped<IGeoImportReadStore, GeoImportReadStore>();
        services.AddScoped<ISourceCatalog, SourceCatalog>();
        services.AddScoped<IPlaceNameRepository, PlaceNameRepository>();
        services.AddScoped<ISuccessionRepository, SuccessionRepository>();
        services.AddScoped<ISuccessionReadStore, SuccessionReadStore>();
        services.AddScoped<IPostalZoneRepository, PostalZoneRepository>();
        services.AddScoped<IPostalZoneReadStore, PostalZoneReadStore>();
        services.AddScoped<IAddressReadStore, AddressReadStore>();
        services.AddScoped<ICountrySettingsRepository, CountrySettingsRepository>();
        services.AddScoped<IPartyRepository, PartyRepository>();
        services.AddScoped<IPartyReadStore, PartyReadStore>();
        services.AddScoped<ITenantCompanyRepository, TenantCompanyRepository>();
        services.AddScoped<ITenantCompanyReadStore, TenantCompanyReadStore>();
        services.AddScoped<Mdm.Application.SuiteTenants.ISuiteTenantReadStore, SuiteTenantReadStore>();
        services.AddScoped<ILocationRepository, LocationRepository>();
        services.AddScoped<ILocationReadStore, LocationReadStore>();
        services.TryAddSingleton(TimeProvider.System);

        // Proyección del tenant de SSM (D-033): lectura siempre; consumidor solo con TenantProjection:BootstrapServers.
        services.AddTenantProjection<MdmDbContext>(configuration);

        // Borrado de los datos de un tenant cuando SSM lo pide: usa el mismo DbContext del alcance que el consumidor.
        services.AddScoped<ITenantDataEraser, SqlServerTenantDataEraser>();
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

    /// <summary>Las importaciones y las sucesiones se trabajan en toda réplica que no lo apague; los eventos, solo si hay un Kafka configurado (D-077).</summary>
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

        var kafka = configuration.GetSection(KafkaOptions.Section);
        services.Configure<KafkaOptions>(kafka);
        if ((kafka.Get<KafkaOptions>() ?? new KafkaOptions()).Enabled)
        {
            services.AddSingleton<IOutboxPublisher, KafkaOutboxPublisher>();
            services.AddSingleton<OutboxDispatcherSettings>();
            services.AddHostedService<OutboxDispatcher>();
        }
    }
}
