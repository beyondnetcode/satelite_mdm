using System.Globalization;
using System.Security.Cryptography;
using FluentAssertions;
using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest.Infrastructure;

/// <summary>Base de las pruebas contra SQL Server real: salto sin Docker y utilidades de siembra.</summary>
public abstract class MsSqlTestBase(MsSqlContainerFixture fixture)
{
    protected static readonly ActorId Actor = ActorId.Create("prueba");

    private static readonly DateOnly RegisteredOn = new(2026, 6, 15);

    protected MsSqlContainerFixture Fixture { get; } = fixture;

    /// <summary>Prefijo único por prueba: la base se comparte dentro de la colección.</summary>
    protected string Unique { get; } = Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();

    /// <summary>Salta la prueba, con el motivo, si no hay contenedor.</summary>
    protected void RequireSqlServer() =>
        Assert.SkipUnless(Fixture.IsAvailable, Fixture.UnavailableReason);

    /// <summary>
    /// Un socio con una sede, un rol y su asiento de auditoría, sin guardar todavía. Con <paramref name="company"/>, su rol es ante esa
    /// empresa.
    /// </summary>
    protected static async Task<Party> AddPartyAsync(MdmDbContext context, string code, Guid? company = null)
    {
        var repository = new PartyRepository(context);
        var facts = new PartyFacts { InternalCompanies = new HashSet<Guid>(company is { } id ? [id] : []) };
        var operation = new PartyOperation(Actor, RegisteredOn, await repository.GetCatalogsAsync(), facts);
        var number = RandomNumberGenerator.GetInt32(100_000_000).ToString("D8", CultureInfo.InvariantCulture);
        var party = Party.Register(
            new NewParty(
                PartyType.ORGANIZATION,
                Code.Create(code),
                new PartyNames("Socio " + code, null),
                new NewIdentifier(new IdentifierKey("PE", "PE-PARTIDA", number), RegisteredOn) { IsPrimary = true },
                [new NewRole("CUSTOMER", new Validity(RegisteredOn, null), company)]),
            operation).Value;
        party.OpenEstablishment(Code.Create("S1"), new EstablishmentData("BRANCH", "Sede", new PostalAddress("Av. Uno 1", "PE")), operation)
            .IsSuccess.Should().BeTrue();
        await repository.AddAsync(party);
        new SqlServerAuditTrail(context, TimeProvider.System)
            .Append(new AuditEntry(AuditActions.PartyRegistered, party.PartyId, null, "prueba", "Alta inicial"));
        return party;
    }

    /// <summary>El mismo socio, guardado en un contexto propio, como lo haría una petición de ese tenant.</summary>
    protected async Task<Party> SavePartyAsync(string code, Guid? tenant = null)
    {
        await using var context = Fixture.CreateContext(tenant);
        var party = await AddPartyAsync(context, code);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(TestContext.Current.CancellationToken);
        return party;
    }
}
