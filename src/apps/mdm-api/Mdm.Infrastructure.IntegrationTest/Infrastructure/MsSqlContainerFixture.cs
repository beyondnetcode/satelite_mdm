using System.Text.Json;
using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Testcontainers.MsSql;
using Mdm.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest.Infrastructure;

/// <summary>
/// Levanta UN contenedor de SQL Server 2022 por colección y le aplica las migraciones como lo hace
/// quien despliega (<see cref="MdmDatabaseMigrator"/>). Sin Docker no falla: deja
/// <see cref="IsAvailable"/> en <c>false</c> y cada prueba se salta con el motivo, de modo que un
/// equipo sin Docker no queda en rojo por algo que no es del código.
/// </summary>
public sealed class MsSqlContainerFixture : IAsyncLifetime
{
    /// <summary>Imagen oficial de SQL Server 2022. MDM-001 no fija versión ni nivel de compatibilidad (G-321).</summary>
    public const string Image = "mcr.microsoft.com/mssql/server:2022-latest";

    private MsSqlContainer? _container;

    public string ConnectionString { get; private set; } = string.Empty;

    public bool IsAvailable { get; private set; }

    /// <summary>Por qué no hay contenedor, si no lo hay.</summary>
    public string UnavailableReason { get; private set; } = "contenedor no iniciado";

    public async ValueTask InitializeAsync()
    {
        try
        {
            _container = new MsSqlBuilder(Image).Build();
            await _container.StartAsync();
            ConnectionString = _container.GetConnectionString();
            await using var context = CreateContext();
            await MdmDatabaseMigrator.MigrateAsync(context);
            foreach (var tenant in ProjectedTenants)
            {
                await ProjectTenantAsync(tenant);
            }

            IsAvailable = true;
        }
        // Sin contenedor se saltan; con él, un fallo de la migración es un fallo de la prueba.
        catch (Exception ex) when (ex is not OperationCanceledException && ConnectionString.Length == 0)
        {
            // Se registra el motivo y se sigue: las pruebas se saltan, no fallan.
            UnavailableReason = $"Docker/SQL Server no disponible: {ex.GetType().Name}: {FirstLine(ex.Message)}";
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (_container is not null)
        {
            await _container.DisposeAsync();
        }
    }

    /// <summary>Tenant de la suite con el que trabajan las pruebas salvo que pidan otro (ADR-0010).</summary>
    public static readonly Guid DefaultTenant = Guid.Parse("a1a1a1a1-0000-0000-0000-00000000000a");

    /// <summary>
    /// Tenants que la proyección de SSM conoce al empezar (D-033): <c>Tenants.TenantId</c> es clave foránea a ella. Las
    /// pruebas que usan otro tenant lo proyectan con <see cref="ProjectTenantAsync"/>.
    /// </summary>
    public static readonly IReadOnlyList<Guid> ProjectedTenants =
    [
        DefaultTenant,
        Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b"),
        Guid.Parse("b3b3b3b3-0000-0000-0000-00000000000b"),
    ];

    private long _sequence;

    /// <summary>Aplica un estado de <c>ssm.tenant.state</c> como lo haría el consumidor (sin tenant de petición).</summary>
    public Task<ProjectionOutcome> ProjectTenantAsync(Guid tenant, string status = TenantStatuses.Active, params string[] entitlements) =>
        ProjectAsync(tenant, (status, entitlements, null));

    /// <summary>Un estado de un tenant activo con esa región, o sin ella.</summary>
    public Task<ProjectionOutcome> ProjectRegionAsync(Guid tenant, TenantRegion? region) => ProjectAsync(tenant, (TenantStatuses.Active, [], region));

    private async Task<ProjectionOutcome> ProjectAsync(Guid tenant, (string Status, string[] Entitlements, TenantRegion? Region) state)
    {
        var (status, entitlements, region) = state;
        var payload = JsonSerializer.Serialize(new
        {
            tenantId = tenant,
            sequence = Interlocked.Increment(ref _sequence),
            code = "T" + tenant.ToString("N")[..12].ToUpperInvariant(),
            name = "Tenant " + tenant,
            type = "EXTERNAL",
            status,
            entitlements = entitlements.Length == 0 ? ["MDM"] : entitlements,
            region,
        });
        await using var context = new MdmDbContext(Options());
        return await new TenantProjector<MdmDbContext>(context, "MDM", TimeProvider.System).ApplyAsync(Guid.NewGuid(), payload, CancellationToken.None);
    }

    /// <summary>
    /// Un contexto nuevo (cada uno con su propio rastreo, como dos solicitudes distintas) que actúa en nombre
    /// del tenant indicado, como lo haría una petición con ese <c>tenant_id</c> en el portador.
    /// </summary>
    public MdmDbContext CreateContext(Guid? tenant = null) =>
        new(Options(), new FixedTenantContext(tenant ?? DefaultTenant));

    private DbContextOptions<MdmDbContext> Options() =>
        new DbContextOptionsBuilder<MdmDbContext>()
            .UseSqlServer(ConnectionString, sql =>
            {
                sql.MigrationsAssembly(DependencyInjection.MigrationsAssembly);
                sql.MigrationsHistoryTable("__EFMigrationsHistory", MdmDbContext.Schema);
            })
            .Options;

    /// <summary>
    /// Inserta una sede por SQL directo, como lo haría otro escritor, para provocar el choque con
    /// el índice único que el dominio no puede ver desde su copia cargada del agregado.
    /// </summary>
    public async Task InsertBranchRowAsync(Guid tenantId, string code)
    {
        await using var context = CreateContext();
        var now = DateTimeOffset.UtcNow;
        await context.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO mdm.TenantBranches
                (Id, TenantId, Code, Name, IsActive, IsClosed, CreatedBy, CreatedAt, AuditTimeSpan)
            VALUES ({Guid.NewGuid()}, {tenantId}, {code}, {"Sede " + code}, 1, 0, {"otro-escritor"}, {now}, {"0"})
            """);
    }

    private sealed class FixedTenantContext(Guid tenant) : Mdm.Application.Common.ITenantContext
    {
        public Guid? TenantId => tenant;
    }

    private static string FirstLine(string message) => message.Split('\n', 2)[0].Trim();
}

[CollectionDefinition(Name)]
public sealed class MsSqlCollection : ICollectionFixture<MsSqlContainerFixture>
{
    public const string Name = "MsSql";
}

/// <summary>
/// Una base propia para las pruebas que cambian datos de la plataforma: en la común, las demás cuentan los lugares que cargan las
/// migraciones. Corre después de las otras para no tener dos SQL Server a la vez.
/// </summary>
[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class OwnMsSqlCollection : ICollectionFixture<MsSqlContainerFixture>
{
    public const string Name = "MsSqlPropio";
}
