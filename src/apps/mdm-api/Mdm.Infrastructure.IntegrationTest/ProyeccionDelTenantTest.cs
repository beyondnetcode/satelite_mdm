using FluentAssertions;
using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// La proyección del tenant de SSM en la base de MDM (D-033): segmenta por clave foránea, solo la escribe el consumidor y
/// absorbe duplicados y versiones viejas.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class ProyeccionDelTenantTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    [Fact]
    public async Task No_hay_organizacion_para_un_tenant_que_la_suite_no_conoce()
    {
        RequireSqlServer();
        var desconocido = Guid.NewGuid();
        await using var context = Fixture.CreateContext(desconocido);
        var repository = new SqlServerTenantRepository(context);
        await repository.AddAsync(NewTenant("X" + Unique[..8]));

        var act = () => repository.SaveChangesAsync();

        (await act.Should().ThrowAsync<Exception>()).Which.ToString().Should().Contain("FK_Tenants_tenant_TenantId");
    }

    [Fact]
    public async Task Con_el_tenant_proyectado_la_organizacion_se_guarda()
    {
        RequireSqlServer();
        var tenant = Guid.NewGuid();
        (await Fixture.ProjectTenantAsync(tenant)).Should().Be(ProjectionOutcome.Created);
        var organization = NewTenant("P" + Unique[..8]);
        var organizationId = organization.TenantId.GetValue();
        await using (var context = Fixture.CreateContext(tenant))
        {
            var repository = new SqlServerTenantRepository(context);
            await repository.AddAsync(organization);
            await repository.SaveChangesAsync();
        }

        await using var verify = Fixture.CreateContext(tenant);
        (await verify.Tenants.AsNoTracking().SingleAsync(t => t.Id == organizationId, TestContext.Current.CancellationToken))
            .TenantId.Should().Be(tenant);
    }

    [Fact]
    public async Task Una_peticion_con_tenant_no_escribe_la_proyeccion()
    {
        RequireSqlServer();
        var tenant = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(tenant);
        await using var request = Fixture.CreateContext();
        var row = await request.Set<TenantProjection>().SingleAsync(t => t.SsmTenantParentId == tenant, TestContext.Current.CancellationToken);
        request.Remove(row);

        var act = () => request.SaveChangesAsync(TestContext.Current.CancellationToken);

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*solo la escribe el consumidor*");
    }

    [Fact]
    public async Task La_region_se_guarda_se_cambia_y_se_quita_y_una_peticion_con_tenant_no_la_escribe()
    {
        RequireSqlServer();
        var ct = TestContext.Current.CancellationToken;
        var tenant = Guid.NewGuid();
        var chile = new TenantRegion("CL", "America/Santiago", "es-CL", "dd/MM/yyyy", "h23", 1, "CLP", "metric");
        foreach (var region in new[] { null, chile, chile with { CurrencyCode = "USD" } })
        {
            await Fixture.ProjectRegionAsync(tenant, region);
            await using var reader = Fixture.CreateContext(tenant);
            (await new TenantDirectory<MdmDbContext>(reader).FindAsync(tenant, ct))!.Region.Should().Be(region);
        }

        await using (var request = Fixture.CreateContext(tenant))
        {
            var row = await request.Set<TenantProjection>().SingleAsync(t => t.SsmTenantParentId == tenant, ct);
            request.Entry(row.Region!).Property(r => r.CountryCode).CurrentValue = "PE";
            var act = () => request.SaveChangesAsync(ct);
            await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*solo la escribe el consumidor*");
        }

        await Fixture.ProjectRegionAsync(tenant, null);
        await using var context = Fixture.CreateContext(tenant);
        (await new TenantDirectory<MdmDbContext>(context).FindAsync(tenant, ct))!.Region.Should().BeNull();
    }

    [Fact]
    public async Task El_consumidor_aplica_solo_versiones_nuevas_y_no_repite()
    {
        RequireSqlServer();
        var tenant = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(tenant);
        await Fixture.ProjectTenantAsync(tenant, TenantStatuses.Suspended);

        await using var context = Fixture.CreateContext();
        var stored = await context.Set<TenantProjection>().AsNoTracking().SingleAsync(t => t.SsmTenantParentId == tenant, TestContext.Current.CancellationToken);
        stored.Status.Should().Be(TenantStatuses.Suspended);
        stored.IsOperative.Should().BeFalse();
        var directory = new TenantDirectory<MdmDbContext>(context);
        (await directory.FindAsync(tenant, TestContext.Current.CancellationToken))!.SourceSequence.Should().Be(stored.SourceSequence);
    }
}
