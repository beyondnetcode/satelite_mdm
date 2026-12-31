using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>La empresa del tenant contra SQL Server real (D-080). Cada prueba usa un tenant propio: solo puede haber un vínculo por tenant.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class EmpresaDelTenantTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly DateTimeOffset Now = new(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Reset = new(2026, 12, 24, 10, 0, 0, TimeSpan.Zero);

    private readonly Guid _tenant = Guid.NewGuid();
    private int _sequence;

    private async Task<Party> CompanyAsync(Guid tenant)
    {
        await using var context = Fixture.CreateContext(tenant);
        var repository = new PartyRepository(context);
        var number = (++_sequence).ToString("D8", System.Globalization.CultureInfo.InvariantCulture);
        var validity = new Validity(new DateOnly(2026, 1, 1), null);
        var party = Party.Register(
            new NewParty(
                PartyType.ORGANIZATION,
                Code.Create("E" + number),
                new PartyNames("Empresa " + number, null),
                new NewIdentifier(new IdentifierKey("CL", "CL-RUT", number + "0"), validity.From) { IsPrimary = true },
                [new NewRole(RoleType.InternalCompany, validity, null)]),
            new PartyOperation(Actor, Today, Relaxed(await repository.GetCatalogsAsync()), new PartyFacts())).Value;
        await repository.AddAsync(party);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(TestContext.Current.CancellationToken);
        return party;
    }

    /// <summary>El RUT sin comprobar su formato: aquí solo importa que sea un identificador fiscal.</summary>
    private static PartyCatalogs Relaxed(PartyCatalogs catalogs) => catalogs with
    {
        Schemes = catalogs.Schemes.ToDictionary(s => s.Key, s => s.Value with { Pattern = null, MinLength = 1, MaxLength = 50, IsActive = true }),
    };

    private async Task LinkAsync(Party party)
    {
        await using var context = Fixture.CreateContext(_tenant);
        await new TenantCompanyRepository(context).AddAsync(TenantCompany.Link(party, Today, Now, Actor).Value);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    private async Task<TenantCompanyRecord?> RowAsync()
    {
        await using var context = Fixture.CreateContext(_tenant);
        return await context.TenantCompanies.AsNoTracking().SingleOrDefaultAsync();
    }

    [Fact]
    public async Task El_vinculo_se_lee_con_los_datos_del_socio_y_solo_lo_ve_su_tenant()
    {
        RequireSqlServer();
        await Fixture.ProjectTenantAsync(_tenant);
        var party = await CompanyAsync(_tenant);
        await using var context = Fixture.CreateContext(_tenant);
        var store = new TenantCompanyReadStore(context);
        (await store.GetAsync(Today, CancellationToken.None)).Should().Match<Mdm.Application.Parties.DTOs.TenantCompanyDto>(
            d => d.TenantId == _tenant && d.PartyId == null && d.Version == null && !d.IsCurrentCompany);

        await LinkAsync(party);

        var read = await store.GetAsync(Today, CancellationToken.None);
        (read.PartyId, read.LegalName, read.Version, read.IsCurrentCompany).Should().Be((party.PartyId, party.Names.LegalName, Now.ToUnixTimeMilliseconds(), true));
        read.TaxId!.Value.Should().Be(party.Identifiers[0].Key.Value);
        (await store.GetAsync(new DateOnly(2025, 1, 1), CancellationToken.None)).Should()
            .Match<Mdm.Application.Parties.DTOs.TenantCompanyDto>(d => d.PartyId == party.PartyId && !d.IsCurrentCompany && d.TaxId == null);
        await using var other = Fixture.CreateContext();
        (await other.TenantCompanies.AnyAsync(c => c.PartyId == party.PartyId)).Should().BeFalse();
    }

    [Fact]
    public async Task La_base_no_admite_un_socio_de_otro_tenant_ni_dos_empresas_del_mismo()
    {
        RequireSqlServer();
        await Fixture.ProjectTenantAsync(_tenant);
        var foreign = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(foreign);

        var linkForeign = async () => await LinkAsync(await CompanyAsync(foreign));
        (await linkForeign.Should().ThrowAsync<DbUpdateException>()).WithInnerException<SqlException>().Which.Message.Should().Contain("FK_TenantCompanies_PartyId");

        await LinkAsync(await CompanyAsync(_tenant));
        var second = async () => await LinkAsync(await CompanyAsync(_tenant));
        (await second.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.TenantCompany);
    }

    [Fact]
    public async Task Cambiar_o_quitar_con_una_version_vieja_no_pisa_el_cambio_de_otro()
    {
        RequireSqlServer();
        await Fixture.ProjectTenantAsync(_tenant);
        await LinkAsync(await CompanyAsync(_tenant));
        var other = await CompanyAsync(_tenant);
        await using var slow = Fixture.CreateContext(_tenant);
        var stale = (await new TenantCompanyRepository(slow).GetAsync())!;
        await using (var fast = Fixture.CreateContext(_tenant))
        {
            var repository = new TenantCompanyRepository(fast);
            var company = (await repository.GetAsync())!;
            company.Change(other, Today, Actor).IsSuccess.Should().BeTrue();
            await repository.UpdateAsync(company);
            await new SqlServerUnitOfWork(fast).SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        await new TenantCompanyRepository(slow).RemoveAsync(stale);
        var save = () => new SqlServerUnitOfWork(slow).SaveChangesAsync(TestContext.Current.CancellationToken);

        await save.Should().ThrowAsync<ConcurrencyConflictException>();
        (await RowAsync()).Should().Match<TenantCompanyRecord>(r => r.PartyId == other.PartyId && r.Version == Now.ToUnixTimeMilliseconds() + 1);
    }

    [Theory]
    [InlineData(-1, false)]
    [InlineData(1, true)]
    public async Task Empezar_de_cero_borra_el_vinculo_solo_si_borra_su_socio(int hours, bool kept)
    {
        RequireSqlServer();
        await Fixture.ProjectTenantAsync(_tenant);
        var party = await CompanyAsync(_tenant);
        await LinkAsync(party);
        await using var context = Fixture.CreateContext(_tenant);
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, Reset.AddHours(hours)));

        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(_tenant, Reset), CancellationToken.None);

        (await context.Parties.AnyAsync()).Should().Be(kept);
        (await RowAsync() is not null).Should().Be(kept);
    }

    [Fact]
    public async Task Eliminar_el_tenant_borra_su_vinculo_y_no_el_de_otro()
    {
        RequireSqlServer();
        await Fixture.ProjectTenantAsync(_tenant);
        await LinkAsync(await CompanyAsync(_tenant));
        var gone = Guid.NewGuid();
        await Fixture.ProjectTenantAsync(gone);
        var company = await CompanyAsync(gone);
        await using var context = Fixture.CreateContext(gone);
        await new TenantCompanyRepository(context).AddAsync(TenantCompany.Link(company, Today, Now, Actor).Value);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(TestContext.Current.CancellationToken);
        context.ChangeTracker.Clear();

        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(gone, null), CancellationToken.None);

        (await context.TenantCompanies.AnyAsync()).Should().BeFalse();
        (await context.Parties.AnyAsync()).Should().BeFalse();
        (await RowAsync()).Should().NotBeNull();
    }
}
