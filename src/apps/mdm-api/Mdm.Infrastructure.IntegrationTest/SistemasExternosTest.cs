using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.ExternalSystems;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>El catálogo de sistemas externos contra SQL Server real: aislamiento, concurrencia, unicidad y borrado del tenant (D-106).</summary>
[Collection(MsSqlCollection.Name)]
public sealed class SistemasExternosTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly Guid Tenant = Guid.Parse("a1a1a1a1-0000-0000-0000-00000000000a");
    private static readonly Guid Other = Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b");
    private static readonly DateTimeOffset Reset = new(2026, 12, 24, 10, 0, 0, TimeSpan.Zero);
    private static readonly ExternalSystemObjectType Company = new("COMPANY", "Empresa", IsActive: true, ExternalObjectKinds.Party | ExternalObjectKinds.Service);

    private static readonly ExternalSystemData Sap = new("SAP", SystemOrigin.GROUP, AcceptsReferences: true)
    {
        Description = "ERP del grupo",
        Instances = [new ExternalSystemInstance("PRD-100", "Producción", IsActive: true)],
        ObjectTypes = [Company],
    };

    private string CodeOf(string suffix) => "S" + Unique.Replace('-', '_') + suffix;

    private async Task<ExternalSystem> AddAsync(MdmDbContext context, string suffix)
    {
        var system = ExternalSystem.Register(SystemCode.Create(CodeOf(suffix)), Sap, Actor).Value;
        await new ExternalSystemRepository(context).AddAsync(system);
        await context.SaveChangesAsync();
        context.ChangeTracker.Clear();
        return system;
    }

    [Fact]
    public async Task Se_guarda_entero_cambia_por_diferencias_y_otro_tenant_no_lo_ve()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Tenant);
        var added = await AddAsync(context, "A");
        var repository = new ExternalSystemRepository(context);

        var system = (await repository.GetAsync(added.Code.GetValue()))!;
        system.Data.Should().BeEquivalentTo(Sap);
        system.Change(Sap with { ObjectTypes = [Company with { IsActive = false }, Company with { Code = "ASSET" }] }, Actor).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(system);
        await context.SaveChangesAsync();
        context.ChangeTracker.Clear();

        var read = (await new ExternalSystemReadStore(context).GetAsync(added.Code.GetValue(), CancellationToken.None))!;
        read.Version.Should().Be(2);
        read.ObjectTypes.Select(t => (t.Code, t.IsActive)).Should().Equal(("ASSET", true), ("COMPANY", false));
        read.ObjectTypes[0].AppliesTo.Should().Equal("PARTY", "SERVICE");
        (await new ExternalSystemReadStore(context).GetAsync(added.Code.GetValue().ToLowerInvariant(), CancellationToken.None)).Should().BeNull("el código es exacto");
        (await new LocationRepository(context).FindExternalSystemAsync(added.ExternalSystemId)).Should().Be(new ExternalSystemState(true, true));

        await using var adversary = Fixture.CreateContext(Other);
        (await new ExternalSystemRepository(adversary).GetAsync(added.Code.GetValue())).Should().BeNull();
        (await new LocationRepository(adversary).FindExternalSystemAsync(added.ExternalSystemId)).Should().BeNull();
        (await adversary.ExternalSystemObjectTypes.CountAsync(t => t.ExternalSystemId == added.ExternalSystemId)).Should().Be(0);
    }

    [Fact]
    public async Task Dos_altas_del_mismo_codigo_y_dos_cambios_a_la_vez_chocan()
    {
        RequireSqlServer();
        await using var first = Fixture.CreateContext(Tenant);
        await using var second = Fixture.CreateContext(Tenant);
        var added = await AddAsync(first, "C");
        var code = added.Code.GetValue();

        await new ExternalSystemRepository(second).AddAsync(ExternalSystem.Register(SystemCode.Create(code), Sap, Actor).Value);
        (await FluentActions.Awaiting(() => new SqlServerUnitOfWork(second).SaveChangesAsync(CancellationToken.None)).Should().ThrowAsync<DuplicateKeyConflictException>())
            .Which.Constraint.Should().Be(DuplicateKeyConflictException.ExternalSystemCode);
        second.ChangeTracker.Clear();

        var (a, b) = (new ExternalSystemRepository(first), new ExternalSystemRepository(second));
        var (one, two) = ((await a.GetAsync(code))!, (await b.GetAsync(code))!);
        one.Deactivate(Actor).IsSuccess.Should().BeTrue();
        two.Deactivate(Actor).IsSuccess.Should().BeTrue();
        await a.UpdateAsync(one);
        await first.SaveChangesAsync();
        await b.UpdateAsync(two);
        await FluentActions.Awaiting(() => new SqlServerUnitOfWork(second).SaveChangesAsync(CancellationToken.None)).Should().ThrowAsync<ConcurrencyConflictException>();
    }

    [Fact]
    public async Task Empezar_de_cero_borra_los_anteriores_y_eliminar_el_tenant_los_borra_todos()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Tenant);
        await using var transaction = await context.Database.BeginTransactionAsync();
        var (old, recent) = (await AddAsync(context, "V"), await AddAsync(context, "N"));
        await context.ExternalSystems.Where(s => s.Id == old.ExternalSystemId).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, Reset));
        await context.ExternalSystems.Where(s => s.Id == recent.ExternalSystemId).ExecuteUpdateAsync(s => s.SetProperty(x => x.CreatedAt, Reset.AddMilliseconds(1)));

        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(Tenant, Reset), CancellationToken.None);
        (await context.ExternalSystems.Select(s => s.Id).ToListAsync()).Should().Contain(recent.ExternalSystemId).And.NotContain(old.ExternalSystemId);

        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(Tenant, null), CancellationToken.None);
        (await context.ExternalSystems.CountAsync()).Should().Be(0);
        (await context.ExternalSystemInstances.CountAsync()).Should().Be(0);
        (await context.ExternalSystemObjectTypes.CountAsync()).Should().Be(0);
        // La base es de toda la colección: lo borrado aquí no se confirma.
        await transaction.RollbackAsync();
    }
}
