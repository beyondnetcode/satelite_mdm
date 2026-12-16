using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common;
using Mdm.Application.Organization.DTOs;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Aislamiento por tenant contra SQL Server real (ADR-0010 capa 1, MDM-SEC-01): lo que guarda el tenant A
/// no existe para el tenant B, ni por id, ni por código, ni en el listado, y un contexto sin tenant no ve nada.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class AislamientoPorTenantTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly Guid TenantB = Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b");

    [Fact]
    public async Task Lo_guardado_por_A_se_sella_con_su_tenant_y_no_existe_para_B()
    {
        RequireSqlServer();
        var tenant = NewTenant("ISO" + Unique);
        await SaveNewAsync(tenant);
        var id = tenant.TenantId.GetValue();

        await using var asA = Fixture.CreateContext();
        await using var asB = Fixture.CreateContext(TenantB);
        var stored = await asA.Tenants.AsNoTracking().SingleAsync(t => t.Id == id);
        var repositoryB = new SqlServerTenantRepository(asB);
        var readB = new TenantReadStore(asB);

        stored.OwnerTenantId.Should().Be(MsSqlContainerFixture.DefaultTenant);
        (await repositoryB.GetByIdAsync(tenant.TenantId)).Should().BeNull();
        (await repositoryB.GetByCodeAsync(tenant.Code)).Should().BeNull();
        (await readB.GetAsync(id, CancellationToken.None)).Should().BeNull();
        (await readB.ListBranchesAsync(id, BranchStatusFilter.All, CancellationToken.None)).Should().BeEmpty();
        var page = await readB.ListAsync(new ListTenantsFilter(1, 100, null, "ISO" + Unique, "code", "asc"), CancellationToken.None);
        page.TotalCount.Should().Be(0);
    }

    [Fact]
    public async Task Sin_tenant_el_contexto_no_ve_ninguna_fila()
    {
        RequireSqlServer();
        await SaveNewAsync(NewTenant("NOT" + Unique));

        await using var sinTenant = Fixture.CreateContext(Guid.Empty);

        (await sinTenant.Tenants.AnyAsync()).Should().BeFalse();
        (await sinTenant.TenantBranches.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task La_pista_de_auditoria_se_guarda_con_el_cambio_y_solo_la_ve_su_tenant()
    {
        RequireSqlServer();
        var tenant = NewTenant("AUD" + Unique);
        await using (var context = Fixture.CreateContext())
        {
            var repository = new SqlServerTenantRepository(context);
            await repository.AddAsync(tenant);
            new SqlServerAuditTrail(context, TimeProvider.System)
                .Append(new AuditEntry(AuditActions.TenantCreated, tenant.TenantId.GetValue(), null, "prueba", "Alta inicial"));
            await repository.SaveChangesAsync();
        }

        await using var asA = Fixture.CreateContext();
        await using var asB = Fixture.CreateContext(TenantB);
        var id = tenant.TenantId.GetValue();

        var entry = await asA.AuditEntries.AsNoTracking().SingleAsync(a => a.OrganizationId == id);
        entry.OwnerTenantId.Should().Be(MsSqlContainerFixture.DefaultTenant);
        entry.Reason.Should().Be("Alta inicial");
        (await asB.AuditEntries.AnyAsync(a => a.OrganizationId == id)).Should().BeFalse();
    }
}
