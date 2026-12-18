using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common;
using Mdm.Application.Organization.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Sedes contra SQL Server real con el tenant como único segmentador (decisión del propietario 2026-12-18, deja
/// sin efecto D-058): dentro del tenant se ven todas las sedes, su bitácora y su auditoría; fuera de él, nada.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class SedesSoloPorTenantTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly Guid TenantB = Guid.Parse("b3b3b3b3-0000-0000-0000-00000000000b");
    private static readonly CancellationToken Ct = CancellationToken.None;

    /// <summary>Organización con dos sedes (S1 desactivada, S2 activa) y tres asientos: sin sede, de S1 y de S2.</summary>
    private async Task<(Guid Org, Guid S1, Guid S2)> SeedAsync()
    {
        var tenant = NewTenant("SED" + Unique);
        var s1 = tenant.AddBranch(Code.Create("S1"), Name.Create("Sede 1"), Actor).Value.BranchId;
        var s2 = tenant.AddBranch(Code.Create("S2"), Name.Create("Sede 2"), Actor).Value.BranchId;
        tenant.DeactivateBranch(s1, Actor).IsSuccess.Should().BeTrue();
        var org = tenant.TenantId.GetValue();

        await using var context = Fixture.CreateContext();
        var repository = new SqlServerTenantRepository(context);
        await repository.AddAsync(tenant);
        var trail = new SqlServerAuditTrail(context, TimeProvider.System);
        trail.Append(new AuditEntry(AuditActions.TenantCreated, org, null, "prueba", null));
        trail.Append(new AuditEntry(AuditActions.BranchDeactivated, org, s1.GetValue(), "prueba", null));
        trail.Append(new AuditEntry(AuditActions.BranchAdded, org, s2.GetValue(), "prueba", null));
        await repository.SaveChangesAsync();
        return (org, s1.GetValue(), s2.GetValue());
    }

    [Fact]
    public async Task El_tenant_ve_todas_sus_sedes_y_otro_tenant_ninguna()
    {
        RequireSqlServer();
        var (org, s1, s2) = await SeedAsync();

        await using var propio = Fixture.CreateContext();
        await using var ajeno = Fixture.CreateContext(TenantB);
        var store = new TenantReadStore(propio);

        (await store.ListBranchesAsync(org, BranchStatusFilter.All, Ct)).Select(b => b.Id).Should().BeEquivalentTo([s1, s2]);
        (await store.GetBranchAsync(org, s2, Ct)).Should().NotBeNull();
        (await new TenantReadStore(ajeno).GetBranchAsync(org, s1, Ct)).Should().BeNull("una sede de otro tenant no existe");
    }

    [Fact]
    public async Task La_bitacora_y_la_auditoria_de_todas_las_sedes_se_ven_dentro_del_tenant()
    {
        RequireSqlServer();
        var (org, s1, s2) = await SeedAsync();

        await using var propio = Fixture.CreateContext();
        await using var ajeno = Fixture.CreateContext(TenantB);

        (await propio.BranchLifecycleEntries.Where(e => e.TenantId == org).Select(e => e.BranchId).Distinct().ToListAsync(Ct))
            .Should().BeEquivalentTo([s1, s2]);
        (await propio.AuditEntries.Where(a => a.OrganizationId == org).Select(a => a.BranchId).ToListAsync(Ct))
            .Should().BeEquivalentTo(new Guid?[] { null, s1, s2 });
        (await ajeno.BranchLifecycleEntries.AnyAsync(e => e.TenantId == org, Ct)).Should().BeFalse();
        (await ajeno.AuditEntries.AnyAsync(a => a.OrganizationId == org, Ct)).Should().BeFalse();
    }

    [Fact]
    public async Task El_repositorio_carga_el_agregado_completo_y_respeta_el_tenant()
    {
        RequireSqlServer();
        var (org, _, _) = await SeedAsync();

        await using var propio = Fixture.CreateContext();
        await using var ajeno = Fixture.CreateContext(TenantB);

        var tenant = await LoadAsync(new SqlServerTenantRepository(propio), org);
        tenant.Branches.Should().HaveCount(2);
        tenant.Suspend(Actor).Error.Should().Be(DomainErrors.Tenant.HasActiveBranches, "S2 sigue activa");
        (await new SqlServerTenantRepository(ajeno).GetByIdAsync(TenantId.Load(org))).Should().BeNull();
    }

    [Fact]
    public async Task Dentro_del_tenant_se_guarda_el_cambio_de_cualquier_sede()
    {
        RequireSqlServer();
        var (org, s1, s2) = await SeedAsync();

        await using (var context = Fixture.CreateContext())
        {
            var repository = new SqlServerTenantRepository(context);
            var tenant = await LoadAsync(repository, org);
            tenant.UpdateBranch(BranchId.Load(s1), Name.Create("Sede 1 renombrada"), Actor).IsSuccess.Should().BeTrue();
            tenant.UpdateBranch(BranchId.Load(s2), Name.Create("Sede 2 renombrada"), Actor).IsSuccess.Should().BeTrue();
            await repository.UpdateAsync(tenant);
            await repository.SaveChangesAsync();
        }

        await using var check = Fixture.CreateContext();
        (await check.TenantBranches.AsNoTracking().SingleAsync(b => b.Id == s1, Ct)).Name.Should().Be("Sede 1 renombrada");
        (await check.TenantBranches.AsNoTracking().SingleAsync(b => b.Id == s2, Ct)).Name.Should().Be("Sede 2 renombrada");
    }
}
