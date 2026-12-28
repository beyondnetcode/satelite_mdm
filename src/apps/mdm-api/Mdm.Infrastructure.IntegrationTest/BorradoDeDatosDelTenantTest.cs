using System.Text.Json;
using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Organization.Tenant;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using TenantAggregate = Mdm.Domain.Organization.Tenant.Tenant;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Cuando SSM pide borrar los datos de un tenant, MDM borra sus organizaciones, sus sedes y su bitácora, y nada más: ni lo que
/// el tenant cargó después de pedir empezar de cero, ni otro tenant, ni los datos de la plataforma, ni la auditoría (ADR-0016). Va por el consumidor real y el contenedor de
/// <c>AddInfrastructure</c>, sin tenant de petición: solo falta Kafka.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class BorradoDeDatosDelTenantTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateTimeOffset Reset = new(2026, 12, 24, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Before = Reset.AddHours(-1);
    private static readonly DateTimeOffset After = Reset.AddMilliseconds(1);

    private readonly Guid _tenant = Guid.NewGuid();
    private readonly Guid _other = Guid.NewGuid();

    /// <summary>Un estado del tenant, tal como lo publica SSM.</summary>
    private sealed record State(Guid Tenant, long Sequence, DateTimeOffset? ResetAt = null, string Status = TenantStatuses.Active);

    /// <summary>Lo que un tenant tiene en MDM, contado sin el filtro global.</summary>
    private sealed record Footprint(int Organizations, int Branches, int Lifecycle, int Audit);

    private sealed class NoTenantContext : ITenantContext
    {
        public Guid? TenantId => null;
    }

    private async Task<(ProjectionOutcome? Outcome, string? Error)> ConsumeAsync(State state, Guid? eventId = null)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Mdm"] = Fixture.ConnectionString,
            ["TenantProjection:SystemCode"] = "MDM",
        }).Build();
        await using var provider = new ServiceCollection()
            .AddInfrastructure(configuration)
            .AddScoped<ITenantContext, NoTenantContext>()
            .BuildServiceProvider();
        var options = Options.Create(new TenantProjectionOptions { SystemCode = "MDM", MaxAttempts = 1 });
        using var consumer = new TenantProjectionConsumer<MdmDbContext>(
            provider.GetRequiredService<IServiceScopeFactory>(),
            new TenantProjectionConsumerSettings(options, TimeProvider.System, NullLoggerFactory.Instance));
        var payload = JsonSerializer.Serialize(new
        {
            tenantId = state.Tenant,
            sequence = state.Sequence,
            code = "T" + state.Tenant.ToString("N")[..12].ToUpperInvariant(),
            name = "Tenant " + state.Tenant,
            type = "EXTERNAL",
            status = state.Status,
            entitlements = new[] { "MDM" },
            dataResetAt = state.ResetAt,
        });
        return await consumer.HandleAsync(eventId ?? Guid.NewGuid(), payload, CancellationToken.None);
    }

    private static TenantAggregate NewOrganization(string code, TenantId? parent = null) =>
        TenantAggregate.Create(new NewTenant(Code.Create(code), Name.Create("Org " + code), OrganizationType.CLIENT, ParentTenantId: parent), Actor).Value;

    /// <summary>Una matriz con dos filiales, una de ellas matriz de otra; cada una con dos sedes, una desactivada, y su asiento.</summary>
    private async Task<TenantId> SeedAsync(Guid tenant, string prefix, DateTimeOffset createdAt)
    {
        await using var context = Fixture.CreateContext(tenant);
        var root = await AddAsync(context, NewOrganization(prefix + "M"));
        var child = await AddAsync(context, NewOrganization(prefix + "F1", root));
        await AddAsync(context, NewOrganization(prefix + "F2", root));
        await AddAsync(context, NewOrganization(prefix + "N", child));
        await context.Tenants.Where(t => t.Code.StartsWith(prefix)).ExecuteUpdateAsync(s => s.SetProperty(t => t.CreatedAt, createdAt));
        return root;
    }

    /// <summary>Una sola organización de ese tenant, creada en el instante dado.</summary>
    private async Task<Guid> SeedOneAsync(TenantAggregate organization, Guid tenant, DateTimeOffset createdAt)
    {
        await using var context = Fixture.CreateContext(tenant);
        var id = (await AddAsync(context, organization)).GetValue();
        await context.Tenants.Where(t => t.Id == id).ExecuteUpdateAsync(s => s.SetProperty(t => t.CreatedAt, createdAt));
        return id;
    }

    private static async Task<TenantId> AddAsync(MdmDbContext context, TenantAggregate organization)
    {
        var closed = organization.AddBranch(Code.Create("S1"), Name.Create("Sede 1"), Actor).Value.BranchId;
        organization.AddBranch(Code.Create("S2"), Name.Create("Sede 2"), Actor).IsSuccess.Should().BeTrue();
        organization.DeactivateBranch(closed, Actor).IsSuccess.Should().BeTrue();
        var repository = new SqlServerTenantRepository(context);
        await repository.AddAsync(organization);
        new SqlServerAuditTrail(context, TimeProvider.System)
            .Append(new AuditEntry(AuditActions.TenantCreated, organization.TenantId.GetValue(), null, "prueba", null));
        await repository.SaveChangesAsync();
        return organization.TenantId;
    }

    private async Task<Footprint> FootprintAsync(Guid tenant)
    {
        await using var context = Fixture.CreateContext(tenant);
        return new Footprint(
            await context.Tenants.CountAsync(),
            await context.TenantBranches.CountAsync(),
            await context.BranchLifecycleEntries.CountAsync(),
            await context.AuditEntries.CountAsync());
    }

    private async Task<int[]> PlatformAsync()
    {
        await using var context = Fixture.CreateContext(Guid.Empty);
        return
        [
            await context.Currencies.CountAsync(), await context.Countries.CountAsync(),
            await context.CountrySettings.CountAsync(), await context.UnitsOfMeasure.CountAsync(),
        ];
    }

    private async Task<TenantProjection> ProjectionAsync(Guid tenant)
    {
        await using var context = Fixture.CreateContext(tenant);
        return (await new TenantDirectory<MdmDbContext>(context).FindAsync(tenant))!;
    }

    [Fact]
    public async Task Borra_matriz_filiales_sedes_y_bitacora_de_ese_tenant_y_conserva_todo_lo_demas()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        await SeedAsync(_tenant, "A" + Unique, Before);
        await SeedAsync(_other, "B" + Unique, Before);
        var before = await FootprintAsync(_tenant);
        var otherBefore = await FootprintAsync(_other);
        var platform = await PlatformAsync();
        before.Should().Be(new Footprint(4, 8, before.Lifecycle, 4));
        before.Lifecycle.Should().BePositive();
        platform.Should().OnlyContain(n => n > 0);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        (await FootprintAsync(_tenant)).Should().Be(new Footprint(0, 0, 0, before.Audit), "la auditoría es de solo inserción (ADR-0016)");
        (await FootprintAsync(_other)).Should().Be(otherBefore);
        (await PlatformAsync()).Should().Equal(platform);
        var projection = await ProjectionAsync(_tenant);
        projection.DataResetAt.Should().Be(Reset);
        projection.IsOperative.Should().BeTrue("empezar de cero no elimina al tenant");
    }

    [Fact]
    public async Task Repetir_el_mensaje_no_borra_lo_que_el_tenant_cargo_despues()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await SeedAsync(_tenant, "R" + Unique, Before);
        var eventId = Guid.NewGuid();
        await ConsumeAsync(new State(_tenant, 2, Reset), eventId);

        // Los mismos códigos vuelven a estar libres: el tenant empieza de cero.
        await SeedAsync(_tenant, "R" + Unique, After);
        var reloaded = await FootprintAsync(_tenant);

        (await ConsumeAsync(new State(_tenant, 2, Reset), eventId)).Outcome.Should().Be(ProjectionOutcome.Duplicate);
        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Stale);
        (await ConsumeAsync(new State(_tenant, 3, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        reloaded.Organizations.Should().Be(4);
        (await FootprintAsync(_tenant)).Should().Be(reloaded);
    }

    [Fact]
    public async Task Un_tenant_eliminado_se_queda_sin_datos_y_no_opera()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1, Status: TenantStatuses.Trial));
        await SeedAsync(_tenant, "E" + Unique, Before);
        await SeedAsync(_tenant, "F" + Unique, After);

        await ConsumeAsync(new State(_tenant, 2, Reset, TenantStatuses.Deleted));

        (await FootprintAsync(_tenant)).Organizations.Should().Be(0);
        var projection = await ProjectionAsync(_tenant);
        projection.Status.Should().Be(TenantStatuses.Deleted);
        projection.IsOperative.Should().BeFalse();
    }

    [Fact]
    public async Task Si_una_organizacion_de_otro_tenant_cuelga_de_las_suyas_no_se_borra_ni_se_confirma_nada()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        await ConsumeAsync(new State(_other, 1));
        var root = await SeedAsync(_tenant, "C" + Unique, Before);
        await SeedOneAsync(NewOrganization("D" + Unique, root), _other, Before);
        var before = await FootprintAsync(_tenant);

        var (outcome, error) = await ConsumeAsync(new State(_tenant, 2, Reset));

        outcome.Should().BeNull("va a la DLQ");
        error.Should().Contain("FK_Tenants_ParentTenantId");
        (await FootprintAsync(_tenant)).Should().Be(before);
        var projection = await ProjectionAsync(_tenant);
        projection.SourceSequence.Should().Be(1);
        projection.DataResetAt.Should().BeNull();

        // Corregido el dato ajeno, un estado posterior repite la petición: borra lo de entonces y conserva lo cargado después.
        await ConsumeAsync(new State(_other, 2, Reset, TenantStatuses.Deleted));
        var kept = await SeedOneAsync(NewOrganization("G" + Unique), _tenant, After);
        (await ConsumeAsync(new State(_tenant, 3, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);
        await using var check = Fixture.CreateContext(_tenant);
        (await check.Tenants.Select(t => t.Id).ToListAsync()).Should().Equal(kept);
    }

    [Fact]
    public async Task Un_mensaje_que_llega_tarde_conserva_lo_cargado_despues_del_instante()
    {
        RequireSqlServer();
        await ConsumeAsync(new State(_tenant, 1));
        var oldRoot = await SeedAsync(_tenant, "H" + Unique, Before);
        await SeedOneAsync(NewOrganization("I" + Unique), _tenant, Reset);
        var newRoot = await SeedAsync(_tenant, "J" + Unique, After);
        var orphan = await SeedOneAsync(NewOrganization("K" + Unique, oldRoot), _tenant, After);
        await using var editor = Fixture.CreateContext(_tenant);
        var repository = new SqlServerTenantRepository(editor);
        var editing = await LoadAsync(repository, orphan);

        (await ConsumeAsync(new State(_tenant, 2, Reset))).Outcome.Should().Be(ProjectionOutcome.Updated);

        var left = await FootprintAsync(_tenant);
        left.Organizations.Should().Be(5, "la creada justo en el instante también se borra");
        left.Branches.Should().Be(10);
        left.Audit.Should().Be(10);
        await using var context = Fixture.CreateContext(_tenant);
        var organizations = await context.Tenants.AsNoTracking().ToListAsync();
        organizations.Should().OnlyContain(t => t.CreatedAt == After);
        (await context.BranchLifecycleEntries.Select(e => e.TenantId).Distinct().ToListAsync())
            .Should().BeEquivalentTo(organizations.Select(t => t.Id), "cada una conserva su bitácora");
        var detached = organizations.Single(t => t.Id == orphan);
        detached.ParentTenantId.Should().BeNull("su matriz se borró");
        var untouched = organizations.Single(t => t.Id == newRoot.GetValue()).Version;
        detached.Version.Should().Be(untouched + 1);
        organizations.Where(t => t.ParentTenantId == newRoot.GetValue()).Should().HaveCount(2)
            .And.OnlyContain(t => t.Version == untouched, "la matriz nueva se conserva y sus filiales no cambian");

        editing.UpdateGeneralData(new TenantGeneralData(Name.Create("Editada"), OrganizationType.CLIENT, null), Actor).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(editing);
        var save = () => repository.SaveChangesAsync();
        await save.Should().ThrowAsync<ConcurrencyConflictException>("la edición empezó con la matriz borrada");
    }
}
