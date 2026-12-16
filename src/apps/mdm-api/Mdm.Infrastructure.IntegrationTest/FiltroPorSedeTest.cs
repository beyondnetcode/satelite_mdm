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
/// Filtro opcional por sede contra SQL Server real: se suma al de tenant en sedes, bitácora y auditoría con
/// sede; la organización no lo lleva; el repositorio carga el agregado completo para sus invariantes; la
/// pertenencia de la sede se comprueba con el filtro de tenant activo; y no se guarda un cambio en otra sede.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class FiltroPorSedeTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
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
    public async Task Sin_sede_se_ven_todas_las_sedes_del_tenant_y_con_sede_solo_esa()
    {
        RequireSqlServer();
        var (org, s1, s2) = await SeedAsync();

        await using var sinSede = Fixture.CreateContext(null, null);
        await using var conS1 = Fixture.CreateContext(null, s1);
        var all = new TenantReadStore(sinSede);
        var onlyS1 = new TenantReadStore(conS1);

        (await all.ListBranchesAsync(org, BranchStatusFilter.All, Ct)).Select(b => b.Id).Should().BeEquivalentTo([s1, s2]);
        (await onlyS1.ListBranchesAsync(org, BranchStatusFilter.All, Ct)).Should().ContainSingle().Which.Id.Should().Be(s1);
        (await onlyS1.GetBranchAsync(org, s1, Ct)).Should().NotBeNull();
        (await onlyS1.GetBranchAsync(org, s2, Ct)).Should().BeNull("otra sede del mismo tenant no existe para la petición acotada");
        (await onlyS1.GetAsync(org, Ct)).Should().NotBeNull("la organización es de nivel tenant y no se acota por sede");
    }

    [Fact]
    public async Task La_bitacora_y_la_auditoria_con_sede_se_acotan_a_la_seleccionada()
    {
        RequireSqlServer();
        var (org, s1, s2) = await SeedAsync();

        await using var sinSede = Fixture.CreateContext(null, null);
        await using var conS1 = Fixture.CreateContext(null, s1);

        (await sinSede.BranchLifecycleEntries.Where(e => e.TenantId == org).Select(e => e.BranchId).Distinct().ToListAsync(Ct))
            .Should().BeEquivalentTo([s1, s2]);
        (await conS1.BranchLifecycleEntries.Where(e => e.TenantId == org).Select(e => e.BranchId).ToListAsync(Ct))
            .Should().NotBeEmpty().And.OnlyContain(b => b == s1);
        (await sinSede.AuditEntries.Where(a => a.OrganizationId == org).Select(a => a.BranchId).ToListAsync(Ct))
            .Should().BeEquivalentTo(new Guid?[] { null, s1, s2 });
        (await conS1.AuditEntries.Where(a => a.OrganizationId == org).Select(a => a.BranchId).ToListAsync(Ct))
            .Should().BeEquivalentTo(new Guid?[] { null, s1 }, "los asientos sin sede son de nivel organización");
    }

    [Fact]
    public async Task El_repositorio_carga_el_agregado_completo_aunque_haya_sede_seleccionada_y_respeta_el_tenant()
    {
        RequireSqlServer();
        var (org, s1, _) = await SeedAsync();

        await using var conS1 = Fixture.CreateContext(null, s1);
        await using var otroTenant = Fixture.CreateContext(TenantB, s1);

        (await LoadAsync(new SqlServerTenantRepository(conS1), org)).Branches.Should().HaveCount(2);
        (await new SqlServerTenantRepository(otroTenant).GetByIdAsync(TenantId.Load(org))).Should().BeNull();
    }

    [Fact]
    public async Task Con_sede_seleccionada_las_invariantes_se_evaluan_sobre_todas_las_sedes()
    {
        RequireSqlServer();
        var (org, s1, _) = await SeedAsync();

        await using var conS1 = Fixture.CreateContext(null, s1);
        var tenant = await LoadAsync(new SqlServerTenantRepository(conS1), org);

        tenant.Suspend(Actor).Error.Should().Be(DomainErrors.Tenant.HasActiveBranches, "S2 sigue activa aunque la petición solo vea S1");
    }

    [Fact]
    public async Task La_pertenencia_de_la_sede_se_comprueba_con_el_filtro_de_tenant()
    {
        RequireSqlServer();
        var (_, s1, _) = await SeedAsync();

        await using var propio = Fixture.CreateContext(null, null);
        await using var ajeno = Fixture.CreateContext(TenantB, null);
        await using var ajenoConSede = Fixture.CreateContext(TenantB, s1);

        (await new TenantReadStore(propio).BranchExistsAsync(s1, Ct)).Should().BeTrue();
        (await new TenantReadStore(ajeno).BranchExistsAsync(s1, Ct)).Should().BeFalse();
        (await new TenantReadStore(ajenoConSede).BranchExistsAsync(s1, Ct)).Should().BeFalse("la sede nunca amplía más allá del tenant");
        (await new TenantReadStore(propio).BranchExistsAsync(Guid.NewGuid(), Ct)).Should().BeFalse();
    }

    [Fact]
    public async Task Con_sede_seleccionada_se_guarda_la_propia_y_se_rechaza_un_cambio_en_otra()
    {
        RequireSqlServer();
        var (org, s1, s2) = await SeedAsync();

        await using (var conS1 = Fixture.CreateContext(null, s1))
        {
            var repository = new SqlServerTenantRepository(conS1);
            var tenant = await LoadAsync(repository, org);
            tenant.UpdateBranch(BranchId.Load(s1), Name.Create("Sede 1 renombrada"), Actor).IsSuccess.Should().BeTrue();
            await repository.UpdateAsync(tenant);
            await repository.SaveChangesAsync();
        }

        await using var otraVez = Fixture.CreateContext(null, s1);
        var again = new SqlServerTenantRepository(otraVez);
        var reloaded = await LoadAsync(again, org);
        reloaded.UpdateBranch(BranchId.Load(s2), Name.Create("Renombrada desde S1"), Actor).IsSuccess.Should().BeTrue();
        await again.UpdateAsync(reloaded);

        var act = () => again.SaveChangesAsync();

        await act.Should().ThrowAsync<InvalidOperationException>().WithMessage("*seleccionada*");
        await using var check = Fixture.CreateContext(null, null);
        (await check.TenantBranches.AsNoTracking().SingleAsync(b => b.Id == s1, Ct)).Name.Should().Be("Sede 1 renombrada");
        (await check.TenantBranches.AsNoTracking().SingleAsync(b => b.Id == s2, Ct)).Name.Should().Be("Sede 2");
    }
}
