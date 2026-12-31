using System.Text.Json;
using Doukast.Tenancy.Projection;
using Microsoft.Extensions.DependencyInjection;
using Testcontainers.MsSql;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>
/// Un contenedor de SQL Server 2022 por colección, con <c>InitialCreate</c> aplicada de forma explícita
/// (<see cref="MdmDatabaseMigrator"/>) y la API completa encima. Sin Docker no falla: deja
/// <see cref="IsAvailable"/> en <c>false</c> y cada prueba se salta con el motivo. Mismo patrón que
/// <c>Infrastructure.IntegrationTest</c>; no se comparte código porque eso obligaría a referenciar un proyecto
/// ejecutable de pruebas.
/// </summary>
public sealed class MdmApiFixture : IAsyncLifetime
{
    /// <summary>Imagen oficial de SQL Server 2022. MDM-001 no fija versión ni nivel de compatibilidad (G-321).</summary>
    public const string Image = "mcr.microsoft.com/mssql/server:2022-latest";

    private readonly TestJwtIssuer _issuer = new();
    private MsSqlContainer? _container;
    private SqlApiFactory? _factory;

    public bool IsAvailable { get; private set; }

    public string UnavailableReason { get; private set; } = "contenedor no iniciado";

    public SqlApiFactory Factory => _factory ?? throw new InvalidOperationException(UnavailableReason);

    public string IssueToken(string audience = TestJwtIssuer.Audience, string? keyId = TestJwtIssuer.KeyId) =>
        _issuer.IssueToken(audience, keyId);

    /// <summary>Portador a medida: p. ej. del tenant B, o sin un scope.</summary>
    public string Issue(TokenSpec spec) => _issuer.Issue(spec);

    private long _sequence;

    /// <summary>
    /// Aplica un estado de <c>ssm.tenant.state</c> a la proyección real, como lo haría el consumidor (D-033): sin él, el
    /// guardia responde 403 a todo portador.
    /// </summary>
    public Task ProjectTenantAsync(Guid tenant, string status = TenantStatuses.Active, params string[] entitlements) =>
        ProjectAsync(tenant, (status, entitlements, null));

    /// <summary>Un tenant activo que eligió esa región en la suite.</summary>
    public Task ProjectRegionAsync(Guid tenant, TenantRegion region) => ProjectAsync(tenant, (TenantStatuses.Active, [], region));

    private async Task ProjectAsync(Guid tenant, (string Status, string[] Entitlements, TenantRegion? Region) state)
    {
        var (status, entitlements, region) = state;
        var payload = JsonSerializer.Serialize(new
        {
            tenantId = tenant,
            sequence = Interlocked.Increment(ref _sequence),
            code = "T" + tenant.ToString("N")[..12].ToUpperInvariant(),
            name = "Tenant " + tenant,
            type = OperativeTenantDirectory.TypeOf(tenant),
            status,
            entitlements = entitlements.Length == 0 ? ["MDM"] : entitlements,
            region,
        });
        await using var scope = Factory.Services.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        await new TenantProjector<MdmDbContext>(context, "MDM", TimeProvider.System).ApplyAsync(Guid.NewGuid(), payload, CancellationToken.None);
    }

    public async ValueTask InitializeAsync()
    {
        try
        {
            _container = new MsSqlBuilder(Image).Build();
            await _container.StartAsync();
            _factory = new SqlApiFactory(_container.GetConnectionString(), _issuer);
            await MdmDatabaseMigrator.MigrateAsync(_factory.Services);
            await ProjectTenantAsync(TestJwtIssuer.TenantA);
            await ProjectTenantAsync(TestJwtIssuer.TenantB);
            await ProjectTenantAsync(TestJwtIssuer.InternalTenant);
            TrafficRecorder.WriteRoutes(_factory);
            IsAvailable = true;
        }
        // Sin contenedor se saltan; con él, un fallo de la migración es un fallo de la prueba.
        catch (Exception ex) when (ex is not OperationCanceledException && _factory is null)
        {
            UnavailableReason = $"Docker/SQL Server no disponible: {ex.GetType().Name}: {ex.Message.Split('\n', 2)[0].Trim()}";
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (_factory is not null)
        {
            await _factory.DisposeAsync();
        }

        if (_container is not null)
        {
            await _container.DisposeAsync();
        }

        _issuer.Dispose();
    }
}

[CollectionDefinition(Name)]
public sealed class MdmApiCollection : ICollectionFixture<MdmApiFixture>
{
    public const string Name = "MdmApi";
}
