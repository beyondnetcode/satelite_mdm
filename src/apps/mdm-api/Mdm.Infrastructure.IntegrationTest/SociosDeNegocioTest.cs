using Doukast.Tenancy.Projection;
using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>El agregado Party contra SQL Server real: catálogos cargados, ida y vuelta, unicidad por tenant y borrado (D-074).</summary>
[Collection(MsSqlCollection.Name)]
public sealed class SociosDeNegocioTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly Guid TenantA = Guid.Parse("a1a1a1a1-0000-0000-0000-00000000000a");

    private readonly string _digits = string.Concat(Guid.NewGuid().ToByteArray().Take(8).Select(b => (char)('0' + (b % 10))));

    private static async Task<PartyOperation> OperationAsync(PartyRepository repository, params Guid[] companies) => new(
        Actor, Today, await repository.GetCatalogsAsync(), new PartyFacts { InternalCompanies = companies.ToHashSet() });

    /// <summary>Una partida registral: ocho dígitos, sin dígito verificador.</summary>
    private NewIdentifier Identifier(int offset = 0) => new(
        new IdentifierKey("PE", "PE-PARTIDA", ((int.Parse(_digits, System.Globalization.CultureInfo.InvariantCulture) + offset) % 100_000_000).ToString("D8", System.Globalization.CultureInfo.InvariantCulture)),
        new DateOnly(2026, 1, 1)) { IsPrimary = true };

    private static NewRole Role(string type, Guid? company = null) => new(type, new Validity(new DateOnly(2026, 1, 1), null), company);

    private async Task<Party> SaveAsync(Guid tenant, NewParty data, params Guid[] companies)
    {
        await using var context = Fixture.CreateContext(tenant);
        var repository = new PartyRepository(context);
        var party = Party.Register(data, await OperationAsync(repository, companies)).Value;
        await repository.AddAsync(party);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(TestContext.Current.CancellationToken);
        return party;
    }

    private NewParty Data(string suffix, int offset = 0, params NewRole[] roles) => new(
        PartyType.ORGANIZATION, Code.Create(Unique + suffix), new PartyNames("Socio " + suffix, null), Identifier(offset), roles);

    private async Task<Party> LoadPartyAsync(Guid id)
    {
        await using var context = Fixture.CreateContext(TenantA);
        return (await new PartyRepository(context).GetAsync(id))!;
    }

    private async Task WriteAsync(Guid id, Func<Party, PartyOperation, bool> change)
    {
        await using var context = Fixture.CreateContext(TenantA);
        var repository = new PartyRepository(context);
        var party = (await repository.GetAsync(id))!;
        change(party, await OperationAsync(repository)).Should().BeTrue();
        await repository.UpdateAsync(party);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    private static Task<int> SetCreatedAsync(MdmDbContext context, Guid id, DateTimeOffset at) =>
        context.Parties.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, at));

    [Fact]
    public async Task La_migracion_carga_los_catalogos()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(Guid.Empty);

        var catalogs = await new PartyRepository(context).GetCatalogsAsync();

        catalogs.Schemes.Should().HaveCount(7);
        catalogs.Schemes["PE-RUC"].Should().Match<IdentifierScheme>(s => s.IsFiscal && s.IsActive && s.MaxLength == 11);
        catalogs.Schemes["EC-RUC"].IsActive.Should().BeFalse();
        catalogs.RoleTypes.Should().HaveCount(15);
        catalogs.RoleTypes[RoleType.InternalCompany].RequiresFiscalIdentifier.Should().BeTrue();
        catalogs.Classifications.Keys.Should().BeEquivalentTo("LEGAL_FORM", "INDUSTRY", "PUBLIC_ENTITY");
        catalogs.Classifications["INDUSTRY"].Should().HaveCount(21);
        catalogs.Kinds.Values.Where(k => k.IsSupported).Select(k => k.Code).Should().BeEquivalentTo("BRANCH", "PLANT");
        catalogs.Countries.Should().Contain("PE");
    }

    [Fact]
    public async Task Una_Party_vuelve_como_se_guardo_con_todas_sus_partes()
    {
        RequireSqlServer();
        var party = await SaveAsync(TenantA, Data("A", 0, Role("CUSTOMER")));
        var address = new PostalAddress("Av. Uno 123", "PE") { LocalityText = "Lima", AdministrativeAreaText = "Lima", PostalCode = "15001" };
        await WriteAsync(party.PartyId, (p, o) =>
            p.Classify(new NewClassification("LEGAL_FORM", "PE-SA", Today, false), o).IsSuccess
            && p.OpenEstablishment(Code.Create("S1"), new EstablishmentData("BRANCH", "Callao", address)
            {
                IsPrincipal = true,
                Purposes = [new(AddressPurpose.FISCAL, true), new(AddressPurpose.PICKUP, false)],
            }, o).IsSuccess);

        var read = await LoadPartyAsync(party.PartyId);

        read.Version.Should().Be(3);
        read.Identifiers.Should().Equal(party.Identifiers);
        read.Roles.Should().Equal(party.Roles);
        read.Classifications.Single().Value.Should().Be("PE-SA");
        var site = read.Establishments.Single();
        site.Data.Address.Should().Be(address);
        site.Purposes.Should().Equal(new EstablishmentPurpose(AddressPurpose.FISCAL, true), new EstablishmentPurpose(AddressPurpose.PICKUP, false));

        await WriteAsync(party.PartyId, (p, o) =>
            p.ChangeEstablishment(site.Id, site.Data with { Purposes = [new(AddressPurpose.PICKUP, true)] }, o).IsSuccess);
        (await LoadPartyAsync(party.PartyId)).Establishments.Single().Purposes.Should().Equal(new EstablishmentPurpose(AddressPurpose.PICKUP, true));
    }

    [Theory]
    [InlineData("PE", "150122", "150122|Av. Uno 123|Miraflores 15074|Lima, Lima")]
    [InlineData("CL", "13120", "|Av. Uno 123|15074 Ñuñoa|Santiago, Metropolitana de Santiago")]
    public async Task Una_direccion_guarda_solo_el_lugar_y_se_lee_con_sus_nombres_y_el_formato_de_su_pais(string country, string code, string published)
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext(TenantA);
        var place = await context.OfficialCodes.Where(c => c.Value == code).Select(c => c.GeoPlaceId).SingleAsync();
        var facts = await new AddressReadStore(context).DescribeAsync(new AddressLookup(country, place, Today), CancellationToken.None);
        facts.Should().Match<AddressGeography>(f => f.HasLadder && f.IsAddressLevel && f.Place!.CountryCode == country);
        var party = await SaveAsync(TenantA, Data("A"));

        await WriteAsync(party.PartyId, (p, o) => p.OpenEstablishment(
            Code.Create("S1"),
            new EstablishmentData("BRANCH", "S", new PostalAddress("Av. Uno 123", country) { GeoPlaceId = place, PostalCode = "15074" }),
            o with { Facts = new PartyFacts { Address = new AddressFacts { HasLadder = true, Place = new AddressPlace(country, true, true), Format = facts.Format } } }).IsSuccess);

        var row = await context.Establishments.AsNoTracking().SingleAsync(e => e.PartyId == party.PartyId);
        (row.GeoPlaceId, row.LocalityText, row.AdministrativeAreaText).Should().Be((place, null, null));
        var address = (await new PartyReadStore(context).GetAsync(party.PartyId, Today, CancellationToken.None))!.Establishments.Single().Address;
        address.GeoPlace!.CanonicalCode.Value.Should().Be(code);
        string.Join('|', address.FormattedLines.Prepend(address.Ubigeo)).Should().Be(published);
    }

    [Fact]
    public async Task La_base_no_admite_un_lugar_que_no_existe_ni_un_texto_junto_al_lugar()
    {
        RequireSqlServer();
        var party = await SaveAsync(TenantA, Data("A"));
        await WriteAsync(party.PartyId, (p, o) => p.OpenEstablishment(Code.Create("S1"), new EstablishmentData("BRANCH", "S", new PostalAddress("Av.", "PE") { LocalityText = "Lima" }), o).IsSuccess);
        await using var context = Fixture.CreateContext(TenantA);
        var sites = context.Establishments.Where(e => e.PartyId == party.PartyId);
        var country = await context.Countries.Where(c => c.Alpha2 == "PE").Select(c => c.Id).SingleAsync();

        var unknownPlace = () => sites.ExecuteUpdateAsync(s => s.SetProperty(e => e.GeoPlaceId, Guid.NewGuid()).SetProperty(e => e.LocalityText, (string?)null));
        var copiedText = () => sites.ExecuteUpdateAsync(s => s.SetProperty(e => e.GeoPlaceId, country));

        (await unknownPlace.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("FK_Establishments_GeoPlaceId");
        (await copiedText.Should().ThrowAsync<SqlException>()).Which.Message.Should().Contain("CK_Establishments_AddressText");
        (await new AddressReadStore(context).GetFormatAsync("BR", CancellationToken.None)).Should().BeNull("Brasil no declaró formato");
    }

    [Fact]
    public async Task Dos_tenants_registran_el_mismo_identificador_y_uno_solo_no_puede_repetirlo()
    {
        RequireSqlServer();
        var other = Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b");
        var mine = await SaveAsync(TenantA, Data("A"));

        await SaveAsync(other, Data("A"));
        var repeatedIdentifier = () => SaveAsync(TenantA, Data("B"));
        var repeatedCode = () => SaveAsync(TenantA, Data("A", 1));

        (await repeatedIdentifier.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.PartyIdentifier);
        (await repeatedCode.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.PartyCode);
        await using var asOther = Fixture.CreateContext(other);
        (await new PartyRepository(asOther).GetAsync(mine.PartyId)).Should().BeNull("otro tenant no la ve");
    }

    [Fact]
    public async Task Dos_escrituras_con_la_misma_version_no_se_pisan()
    {
        RequireSqlServer();
        var id = (await SaveAsync(TenantA, Data("A"))).PartyId;
        await using var slow = Fixture.CreateContext(TenantA);
        var repository = new PartyRepository(slow);
        var stale = (await repository.GetAsync(id))!;
        await WriteAsync(id, (p, o) => p.Rename(new PartyNames("Primero", null), o).IsSuccess);

        stale.AssignRole(Role("CUSTOMER"), await OperationAsync(repository));
        await repository.UpdateAsync(stale);
        var save = () => new SqlServerUnitOfWork(slow).SaveChangesAsync(TestContext.Current.CancellationToken);

        await save.Should().ThrowAsync<ConcurrencyConflictException>();
        (await LoadPartyAsync(id)).Should().Match<Party>(p => p.Names.LegalName == "Primero" && p.Roles.Count == 0);
    }

    [Fact]
    public async Task La_base_no_admite_como_empresa_del_rol_a_un_socio_de_otro_tenant()
    {
        RequireSqlServer();
        var foreign = await SaveAsync(Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b"), Data("X"));

        var save = () => SaveAsync(TenantA, Data("A", 1, Role("CUSTOMER", foreign.PartyId)), foreign.PartyId);

        (await save.Should().ThrowAsync<DbUpdateException>()).WithInnerException<SqlException>().Which.Message.Should().Contain("FK_PartyRoles_CompanyPartyId");
    }

    [Fact]
    public async Task Empezar_de_cero_borra_los_socios_anteriores_y_los_roles_ante_una_empresa_borrada()
    {
        RequireSqlServer();
        var reset = new DateTimeOffset(2026, 12, 24, 10, 0, 0, TimeSpan.Zero);
        var tenant = TenantA;
        var kept = await SaveAsync(tenant, Data("K", 1));
        var company = await SaveAsync(tenant, Data("C", 2));
        var customer = await SaveAsync(tenant, Data("N", 3, Role("CUSTOMER", company.PartyId), Role("SUPPLIER")), company.PartyId);
        var foreign = await SaveAsync(Guid.Parse("b2b2b2b2-0000-0000-0000-00000000000b"), Data("K", 1));
        await WriteAsync(company.PartyId, (p, o) => p.OpenEstablishment(
            Code.Create("S1"), new EstablishmentData("BRANCH", "S", new PostalAddress("Av.", "PE")) { Purposes = [new(AddressPurpose.FISCAL, true)] }, o).IsSuccess);
        await using var context = Fixture.CreateContext(tenant);
        await using var transaction = await context.Database.BeginTransactionAsync();
        await context.Parties.ExecuteUpdateAsync(s => s.SetProperty(p => p.CreatedAt, reset.AddDays(1)));
        await SetCreatedAsync(context, company.PartyId, reset);

        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(tenant, reset), CancellationToken.None);

        var repository = new PartyRepository(context);
        (await repository.GetAsync(company.PartyId)).Should().BeNull();
        (await repository.GetAsync(kept.PartyId))!.Version.Should().Be(1);
        (await repository.GetAsync(customer.PartyId)).Should().Match<Party>(p => p.Version == 2 && p.Roles.Single().RoleTypeCode == "SUPPLIER");

        context.ChangeTracker.Clear();
        await new SqlServerTenantDataEraser(context).EraseAsync(new TenantErasure(tenant, null), CancellationToken.None);
        (await context.Parties.CountAsync()).Should().Be(0);
        (await context.Parties.IgnoreQueryFilters().AnyAsync(p => p.Id == foreign.PartyId)).Should().BeTrue("es de otro tenant");
        // La base es de toda la colección: lo borrado aquí no se confirma.
        await transaction.RollbackAsync();
    }
}
