namespace Mdm.Application.Test.Parties;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Application.Parties;
using Mdm.Application.Parties.Commands;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Orden de los errores, persistencia y auditoría de las escrituras de Party, con puertos simulados.</summary>
public sealed class PartyHandlersTest
{
    private static readonly DateOnly Today = new(2026, 6, 14);

    private static readonly Guid Bellavista = Guid.NewGuid();
    private static readonly PlaceNodeDto BellavistaNode = new(
        new PlaceRefDto(Bellavista, "AdministrativeDivision", "Active", 3, "Bellavista", new CodeRefDto("UBIGEO-INEI", "070102")), "PE", null, "PE/07/0701/070102", [], 1);

    private readonly Mock<IPartyRepository> _parties = new();
    private readonly Mock<IAddressReadStore> _addresses = new();
    private readonly Mock<IUnitOfWork> _unitOfWork = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly PartyWriter _writer;

    public PartyHandlersTest()
    {
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        _user.SetupGet(u => u.ActorId).Returns("ana");
        var clock = new Mock<TimeProvider>();
        // Las 02:00 UTC del día 15 son todavía el 14 en Lima.
        clock.Setup(c => c.GetUtcNow()).Returns(new DateTimeOffset(2026, 6, 15, 2, 0, 0, TimeSpan.Zero));
        _writer = new PartyWriter(_parties.Object, _addresses.Object, _unitOfWork.Object, new RequestAudit(_user.Object, trail.Object), clock.Object);

        // Bellavista existe; cualquier otro lugar, no.
        _addresses.Setup(a => a.DescribeAsync(It.IsAny<AddressLookup>(), It.IsAny<CancellationToken>())).ReturnsAsync((AddressLookup l, CancellationToken _) =>
            new AddressGeography(true, AddressFormat.Generic, l.PlaceId == Bellavista ? BellavistaNode : null, IsAddressLevel: true));

        HashSet<PartyType> organization = [PartyType.ORGANIZATION];
        _parties.Setup(p => p.GetCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new PartyCatalogs(
            new Dictionary<string, IdentifierScheme>
            {
                ["PE-RUC"] = new("PE-RUC", "PE") { MinLength = 11, MaxLength = 11, IsFiscal = true, IsActive = true, AllowedTypes = organization },
            },
            new Dictionary<string, RoleType> { ["CUSTOMER"] = new("CUSTOMER") { IsActive = true, AllowedTypes = organization } })
        {
            Classifications = new Dictionary<string, IReadOnlySet<string>> { ["LEGAL_FORM"] = new HashSet<string> { "PE-SA" } },
            Kinds = new Dictionary<string, EstablishmentKind> { ["BRANCH"] = new("BRANCH", true) },
            Countries = new HashSet<string> { "PE" },
        });
        _parties.Setup(p => p.CurrentCompaniesAsync(It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateOnly>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new HashSet<Guid>());
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static RegisterPartyCommand Registration => new("ORGANIZATION", "acme 1", " Acme S.A. ", new IdentifierInput("PE", "PE-RUC", "2010-0412 447"))
    {
        TradeName = "  ",
        Roles = [new RoleInput("CUSTOMER")],
    };

    private async Task<Party> StoredAsync()
    {
        Party? party = null;
        _parties.Setup(p => p.AddAsync(It.IsAny<Party>(), It.IsAny<CancellationToken>())).Callback<Party, CancellationToken>((added, _) => party = added);
        (await new RegisterPartyCommandHandler(_writer).Handle(Registration, Ct)).IsSuccess.Should().BeTrue();
        _parties.Setup(p => p.GetAsync(party!.PartyId, It.IsAny<CancellationToken>())).ReturnsAsync(party);
        _audit.Clear();
        return party!;
    }

    private void NothingWritten()
    {
        _parties.Verify(p => p.UpdateAsync(It.IsAny<Party>(), It.IsAny<CancellationToken>()), Times.Never);
        _audit.Should().BeEmpty();
    }

    [Fact]
    public async Task El_alta_normaliza_usa_el_dia_de_Lima_y_deja_su_asiento()
    {
        Party? added = null;
        _parties.Setup(p => p.AddAsync(It.IsAny<Party>(), It.IsAny<CancellationToken>())).Callback<Party, CancellationToken>((party, _) => added = party);

        var result = await new RegisterPartyCommandHandler(_writer).Handle(Registration, Ct);

        result.Value.Should().Be(new PartyWritten(added!.PartyId, 1));
        added.Code.GetValue().Should().Be("ACME_1");
        added.Names.Should().Be(new PartyNames("Acme S.A.", null));
        added.Identifiers.Single().Should().Match<PartyIdentifier>(i => i.Key.Value == "20100412447" && i.Validity.From == Today);
        _audit.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.PartyRegistered, added.PartyId, null, "ana", null));
    }

    [Theory]
    [InlineData(DuplicateKeyConflictException.PartyCode, PartyErrors.CodeNotUnique)]
    [InlineData(DuplicateKeyConflictException.PartyIdentifier, PartyErrors.IdentifierDuplicate)]
    public async Task Una_carrera_de_unicidad_se_traduce_al_mismo_codigo(string constraint, string error)
    {
        _unitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DuplicateKeyConflictException(constraint));

        (await new RegisterPartyCommandHandler(_writer).Handle(Registration, Ct)).Error.Should().Be(error);
    }

    [Fact]
    public async Task Sin_usuario_no_se_escribe()
    {
        _user.SetupGet(u => u.ActorId).Returns((string?)null);

        (await new RegisterPartyCommandHandler(_writer).Handle(Registration, Ct)).Error.Should().Be(ApplicationErrors.UserRequired);
        (await new RenamePartyCommandHandler(_writer).Handle(new RenamePartyCommand(Guid.NewGuid(), 1, "X", null), Ct))
            .Error.Should().Be(ApplicationErrors.UserRequired);
        NothingWritten();
    }

    [Fact]
    public async Task Primero_la_existencia_despues_la_version_y_al_final_las_reglas()
    {
        var party = await StoredAsync();
        var handler = new SetPartyRoleActiveCommandHandler(_writer);

        (await handler.Handle(new SetPartyRoleActiveCommand(Guid.NewGuid(), 9, Guid.NewGuid(), true), Ct)).Error.Should().Be(PartyErrors.NotFound);
        (await handler.Handle(new SetPartyRoleActiveCommand(party.PartyId, 9, Guid.NewGuid(), true), Ct)).Error.Should().Be(PartyErrors.NotFound);
        (await handler.Handle(new SetPartyRoleActiveCommand(party.PartyId, 9, party.Roles[0].Id, true), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(new SetPartyRoleActiveCommand(party.PartyId, 1, party.Roles[0].Id, true), Ct)).Error.Should().Be(PartyErrors.RoleAlreadyActive);
        NothingWritten();
    }

    [Fact]
    public async Task Cada_escritura_sube_la_version_y_deja_un_asiento_con_la_parte_afectada()
    {
        var party = await StoredAsync();
        var (id, role) = (party.PartyId, party.Roles[0].Id);

        await new RenamePartyCommandHandler(_writer).Handle(new RenamePartyCommand(id, 1, "Nuevo", "Marca"), Ct);
        await new SetPartyRoleActiveCommandHandler(_writer).Handle(new SetPartyRoleActiveCommand(id, 2, role, false) { Reason = " deuda " }, Ct);
        var classified = await new ClassifyPartyCommandHandler(_writer).Handle(new ClassifyPartyCommand(id, 3, "LEGAL_FORM", "PE-SA"), Ct);
        await new EndPartyPartCommandHandler(_writer).Handle(new EndPartyPartCommand(id, 4, DatedPart.Classification, classified.Value.Id), Ct);
        await new EndPartyPartCommandHandler(_writer).Handle(new EndPartyPartCommand(id, 5, DatedPart.Role, role), Ct);
        await new AssignPartyRoleCommandHandler(_writer).Handle(new AssignPartyRoleCommand(id, 6, new RoleInput("CUSTOMER")), Ct);
        await new ChangePartyStatusCommandHandler(_writer).Handle(new ChangePartyStatusCommand(id, 7, PartyTransition.Suspend), Ct);
        await new ChangePartyStatusCommandHandler(_writer).Handle(new ChangePartyStatusCommand(id, 8, PartyTransition.Activate), Ct);
        await new ChangePartyStatusCommandHandler(_writer).Handle(new ChangePartyStatusCommand(id, 9, PartyTransition.Archive), Ct);

        party.Version.Should().Be(10);
        _audit.Select(a => a.Action).Should().Equal(
            AuditActions.PartyRenamed, AuditActions.PartyRoleSuspended, AuditActions.PartyClassified, AuditActions.PartyClassificationEnded,
            AuditActions.PartyRoleTerminated, AuditActions.PartyRoleAssigned, AuditActions.PartySuspended, AuditActions.PartyActivated,
            AuditActions.PartyArchived);
        _audit[0].BranchId.Should().BeNull();
        _audit[1].Should().Match<AuditEntry>(a => a.BranchId == role && a.Reason == "deuda");
        _audit.Should().OnlyContain(a => a.OrganizationId == id);
    }

    [Fact]
    public async Task Terminar_exige_una_fecha_dentro_de_la_vigencia()
    {
        var party = await StoredAsync();
        var assigned = await new AssignPartyRoleCommandHandler(_writer).Handle(
            new AssignPartyRoleCommand(party.PartyId, 1, new RoleInput("CUSTOMER", new DateOnly(2020, 1, 1), new DateOnly(2020, 12, 31))), Ct);
        var end = new EndPartyPartCommand(party.PartyId, 2, DatedPart.Role, assigned.Value.Id);
        var handler = new EndPartyPartCommandHandler(_writer);

        (await handler.Handle(end with { ValidTo = new DateOnly(2019, 1, 1) }, Ct)).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        (await handler.Handle(end with { ValidTo = new DateOnly(2021, 1, 1) }, Ct)).Error.Should().Be(PartyErrors.Validation.ValidToAfterCurrentValidTo);
        (await handler.Handle(end with { ValidTo = new DateOnly(2020, 6, 1) }, Ct)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public async Task Un_identificador_repetido_se_rechaza_y_uno_libre_se_anade_y_vence()
    {
        var party = await StoredAsync();
        var add = new AddPartyIdentifierCommand(party.PartyId, 1, new IdentifierInput("PE", "PE-RUC", "20131312955"));
        var handler = new AddPartyIdentifierCommandHandler(_writer);
        _parties.Setup(p => p.IdentifierExistsAsync(It.IsAny<IdentifierKey>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await handler.Handle(add, Ct)).Error.Should().Be(PartyErrors.IdentifierDuplicate);

        _parties.Setup(p => p.IdentifierExistsAsync(It.IsAny<IdentifierKey>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);
        var added = await handler.Handle(add, Ct);

        var expired = await new EndPartyPartCommandHandler(_writer).Handle(
            new EndPartyPartCommand(party.PartyId, added.Value.Version, DatedPart.Identifier, added.Value.Id), Ct);
        expired.IsSuccess.Should().BeTrue();
        party.FindIdentifier(added.Value.Id)!.Validity.To.Should().Be(Today);
    }

    [Fact]
    public async Task Una_sede_recorre_su_ciclo_con_un_lugar_de_Geografia_que_existe()
    {
        var party = await StoredAsync();
        var id = party.PartyId;
        var data = new EstablishmentInput("BRANCH", "Callao", new AddressInput("Av. Uno", "PE") { GeoPlaceId = Bellavista }) { Purposes = [new("PICKUP", false), new("FISCAL", true)] };
        var unknown = data with { Address = data.Address! with { GeoPlaceId = Guid.NewGuid() } };

        (await new OpenEstablishmentCommandHandler(_writer).Handle(new OpenEstablishmentCommand(id, 1, "s1", unknown), Ct))
            .Error.Should().Be(AddressErrors.PlaceNotFound);
        var site = (await new OpenEstablishmentCommandHandler(_writer).Handle(new OpenEstablishmentCommand(id, 1, "s1", data), Ct)).Value.Id;
        party.FindEstablishment(site)!.Data.Address!.GeoPlaceId.Should().Be(Bellavista);
        _addresses.Verify(a => a.DescribeAsync(new AddressLookup("PE", Bellavista, Today), It.IsAny<CancellationToken>()));
        party.FindEstablishment(site)!.Purposes.Select(p => p.Purpose.Name).Should().Equal("FISCAL", "PICKUP");

        (await new ChangeEstablishmentCommandHandler(_writer).Handle(new ChangeEstablishmentCommand(id, 2, site, unknown), Ct))
            .Error.Should().Be(AddressErrors.PlaceNotFound);
        await new ChangeEstablishmentCommandHandler(_writer).Handle(new ChangeEstablishmentCommand(id, 2, site, data with { Name = "Lurín" }), Ct);
        var status = new ChangeEstablishmentStatusCommandHandler(_writer);
        await status.Handle(new ChangeEstablishmentStatusCommand(id, 3, site, EstablishmentTransition.Deactivate), Ct);
        await status.Handle(new ChangeEstablishmentStatusCommand(id, 4, site, EstablishmentTransition.Reactivate), Ct);
        await status.Handle(new ChangeEstablishmentStatusCommand(id, 5, site, EstablishmentTransition.Close), Ct);

        party.Version.Should().Be(6);
        party.FindEstablishment(site)!.IsClosed.Should().BeTrue();
        _audit.Should().HaveCount(5).And.OnlyContain(a => a.BranchId == site);
    }

    [Fact]
    public async Task Un_choque_al_guardar_es_una_version_que_cambio()
    {
        var party = await StoredAsync();
        _unitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new ConcurrencyConflictException("choque"));

        (await new RenamePartyCommandHandler(_writer).Handle(new RenamePartyCommand(party.PartyId, 1, "X", null), Ct))
            .Error.Should().Be(ApplicationErrors.VersionMismatch);
    }
}
