using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Aislamiento por tenant contra SQL Server real (ADR-0010 capa 1, MDM-SEC-01): lo que guarda el tenant A
/// no existe para el tenant B, ni por id ni en el listado, y un contexto sin tenant no ve nada.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class AislamientoPorTenantTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly Guid TenantB = Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b");

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Lo_guardado_por_A_se_sella_con_su_tenant_y_no_existe_para_B()
    {
        RequireSqlServer();
        var party = await SavePartyAsync("ISO" + Unique);

        await using var asA = Fixture.CreateContext();
        await using var asB = Fixture.CreateContext(TenantB);

        (await asA.Parties.AsNoTracking().SingleAsync(p => p.Id == party.PartyId, Ct)).TenantId.Should().Be(MsSqlContainerFixture.DefaultTenant);
        (await asA.Establishments.CountAsync(e => e.PartyId == party.PartyId, Ct)).Should().Be(1);
        (await new PartyRepository(asB).GetAsync(party.PartyId, Ct)).Should().BeNull();
        (await new PartyReadStore(asB).GetAsync(party.PartyId, new DateOnly(2026, 6, 15), Ct)).Should().BeNull();
        (await asB.Parties.AnyAsync(p => p.Code == "ISO" + Unique, Ct)).Should().BeFalse();
        (await asB.Establishments.AnyAsync(e => e.PartyId == party.PartyId, Ct)).Should().BeFalse("las sedes tampoco");
    }

    [Fact]
    public async Task Sin_tenant_el_contexto_no_ve_ninguna_fila()
    {
        RequireSqlServer();
        await SavePartyAsync("NOT" + Unique);

        await using var sinTenant = Fixture.CreateContext(Guid.Empty);

        (await sinTenant.Parties.AnyAsync(Ct)).Should().BeFalse();
        (await sinTenant.Establishments.AnyAsync(Ct)).Should().BeFalse();
        (await sinTenant.AuditEntries.AnyAsync(Ct)).Should().BeFalse();
    }

    [Fact]
    public async Task La_pista_de_auditoria_se_guarda_con_el_cambio_y_solo_la_ve_su_tenant()
    {
        RequireSqlServer();
        var party = await SavePartyAsync("AUD" + Unique);

        await using var asA = Fixture.CreateContext();
        await using var asB = Fixture.CreateContext(TenantB);

        var entry = await asA.AuditEntries.AsNoTracking().SingleAsync(a => a.OrganizationId == party.PartyId, Ct);
        entry.TenantId.Should().Be(MsSqlContainerFixture.DefaultTenant);
        entry.Reason.Should().Be("Alta inicial");
        (await asB.AuditEntries.AnyAsync(a => a.OrganizationId == party.PartyId, Ct)).Should().BeFalse();
    }
}
