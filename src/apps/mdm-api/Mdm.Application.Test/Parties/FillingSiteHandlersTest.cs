namespace Mdm.Application.Test.Parties;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Parties;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.Commands;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Escrituras y consultas de los lugares de llenado (D-118), con puertos simulados.</summary>
public sealed class FillingSiteHandlersTest
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly DateTimeOffset Now = new(2026, 6, 15, 17, 0, 0, TimeSpan.Zero);

    private readonly Mock<IPartyRepository> _parties = new();
    private readonly Mock<IFillingSiteReadStore> _store = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly PartyWriter _writer;
    private readonly BusinessClock _clock;
    private readonly Party _party;
    private readonly Guid _establishment;

    public FillingSiteHandlersTest()
    {
        var catalogs = new PartyCatalogs(
            new Dictionary<string, IdentifierScheme>
            {
                ["PE-PARTIDA"] = new("PE-PARTIDA", "PE") { MinLength = 8, MaxLength = 8, IsActive = true, AllowedTypes = new HashSet<PartyType> { PartyType.ORGANIZATION } },
            },
            new Dictionary<string, RoleType>())
        {
            Kinds = new Dictionary<string, EstablishmentKind> { ["BRANCH"] = new("BRANCH", true) },
            FillingSiteKinds = new HashSet<string> { "FIELD" },
            Countries = new HashSet<string> { "PE" },
        };
        var operation = new PartyOperation(ActorId.Create("ana"), Today, catalogs, new PartyFacts());
        _party = Party.Register(
            new NewParty(PartyType.ORGANIZATION, Code.Create("ACME"), new PartyNames("Acme", null), new NewIdentifier(new IdentifierKey("PE", "PE-PARTIDA", "12345678"), Today) { IsPrimary = true }, []),
            operation).Value;
        _establishment = _party.OpenEstablishment(Code.Create("S1"), new EstablishmentData("BRANCH", "Sede", new PostalAddress("Av. Uno", "PE")), operation).Value;

        _parties.Setup(p => p.GetCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(catalogs);
        _parties.Setup(p => p.GetAsync(_party.PartyId, It.IsAny<CancellationToken>())).ReturnsAsync(_party);
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        var user = new Mock<ICurrentUser>();
        user.SetupGet(u => u.ActorId).Returns("ana");
        var time = new Mock<TimeProvider>();
        time.Setup(c => c.GetUtcNow()).Returns(Now);
        _clock = new BusinessClock(time.Object);
        _writer = new PartyWriter(_parties.Object, Mock.Of<IAddressReadStore>(), Mock.Of<IUnitOfWork>(), new RequestAudit(user.Object, trail.Object), _clock);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static FillingSiteInput Field => new("FIELD", " Fundo ") { Location = new FillingPointInput(-12m, -77m) };

    private async Task<FillingSiteRef> OpenAsync()
    {
        var opened = await new OpenFillingSiteCommandHandler(_writer).Handle(
            new OpenFillingSiteCommand(_party.PartyId, _party.Version, _establishment, Field) { Code = "f 1" }, Ct);
        opened.IsSuccess.Should().BeTrue();
        return new FillingSiteRef(_establishment, opened.Value.Id);
    }

    [Fact]
    public async Task Abrir_normaliza_empieza_hoy_y_deja_su_asiento()
    {
        var site = await OpenAsync();

        _party.FindFillingSite(site.SiteId).Should().Match<FillingSite>(s => s.Code == "F_1" && s.Data.Name == "Fundo" && s.Data.Validity.From == Today);
        _audit.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.FillingSiteOpened, _party.PartyId, site.SiteId, "ana", null));
    }

    [Fact]
    public async Task Un_lugar_no_existe_bajo_otra_sede_y_la_version_va_antes_que_las_reglas()
    {
        var site = await OpenAsync();
        var handler = new ChangeFillingSiteStatusCommandHandler(_writer);
        ChangeFillingSiteStatusCommand To(FillingSiteRef target, long version) => new(_party.PartyId, version, target, EstablishmentTransition.Reactivate);

        (await handler.Handle(To(site with { EstablishmentId = Guid.NewGuid() }, 99), Ct)).Error.Should().Be(PartyErrors.NotFound);
        (await handler.Handle(To(site, 99), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(To(site, _party.Version), Ct)).Error.Should().Be(PartyFillingSiteErrors.AlreadyActive);
        _audit.Should().HaveCount(1);
    }

    [Fact]
    public async Task Cada_escritura_deja_su_accion_y_la_parte_afectada()
    {
        var site = await OpenAsync();
        var party = _party.PartyId;
        var zone = (await new AddFillingZoneCommandHandler(_writer).Handle(new AddFillingZoneCommand(party, _party.Version, site, new FillingZoneInput("Andén")) { Code = "A" }, Ct)).Value.Id;
        var status = new ChangeFillingSiteStatusCommandHandler(_writer);
        var zones = new SetFillingZoneActiveCommandHandler(_writer);

        Result[] results =
        [
            await new ChangeFillingZoneCommandHandler(_writer).Handle(new ChangeFillingZoneCommand(party, _party.Version, site, new FillingZoneInput("Andén 2")) { ZoneId = zone }, Ct),
            await zones.Handle(new SetFillingZoneActiveCommand(party, _party.Version, site, zone) { Active = false }, Ct),
            await zones.Handle(new SetFillingZoneActiveCommand(party, _party.Version, site, zone) { Active = true }, Ct),
            await new ChangeFillingSiteCommandHandler(_writer).Handle(new ChangeFillingSiteCommand(party, _party.Version, site, Field), Ct),
            await status.Handle(new ChangeFillingSiteStatusCommand(party, _party.Version, site, EstablishmentTransition.Deactivate) { Reason = "obras" }, Ct),
            await status.Handle(new ChangeFillingSiteStatusCommand(party, _party.Version, site, EstablishmentTransition.Reactivate), Ct),
            await status.Handle(new ChangeFillingSiteStatusCommand(party, _party.Version, site, EstablishmentTransition.Close), Ct),
        ];

        results.Should().OnlyContain(r => r.IsSuccess);
        _audit.Select(a => (a.Action, a.BranchId)).Should().Equal(
            (AuditActions.FillingSiteOpened, site.SiteId), (AuditActions.FillingZoneAdded, zone), (AuditActions.FillingZoneChanged, zone),
            (AuditActions.FillingZoneDeactivated, zone), (AuditActions.FillingZoneReactivated, zone), (AuditActions.FillingSiteChanged, site.SiteId),
            (AuditActions.FillingSiteDeactivated, site.SiteId), (AuditActions.FillingSiteReactivated, site.SiteId), (AuditActions.FillingSiteClosed, site.SiteId));
        _audit.Single(a => a.Action == AuditActions.FillingSiteDeactivated).Reason.Should().Be("obras");
    }

    [Fact]
    public void La_forma_se_comprueba_antes_de_leer_nada()
    {
        var open = new OpenFillingSiteCommandValidator(_clock);
        string? FirstOf(FillingSiteInput data) => open.Validate(new OpenFillingSiteCommand(Guid.NewGuid(), 1, Guid.NewGuid(), data) { Code = "P" }).Errors.FirstOrDefault()?.ErrorMessage;

        FirstOf(Field).Should().BeNull();
        FirstOf(Field with { Name = " " }).Should().Be(DomainErrors.Validation.NameRequired);
        FirstOf(Field with { Location = new FillingPointInput(1m, null) }).Should().Be(PartyFillingSiteErrors.Validation.LocationIncomplete);
        FirstOf(Field with { AcceptedDangerousGoodsCodes = ["3", " "] }).Should().Be(PartyFillingSiteErrors.Validation.DangerousGoodsCodesInvalid);
        FirstOf(Field with { ValidFrom = Today, ValidTo = Today.AddDays(-1) }).Should().NotBeNull();
        var site = new FillingSiteRef(Guid.NewGuid(), Guid.NewGuid());
        new AddFillingZoneCommandValidator().Validate(new AddFillingZoneCommand(Guid.NewGuid(), 1, site, new FillingZoneInput("Z", 100)) { Code = "Z" })
            .Errors.Single().ErrorMessage.Should().Be(PartyFillingSiteErrors.Validation.CapacityOutOfRange);
        new AddFillingZoneCommandValidator().Validate(new AddFillingZoneCommand(Guid.NewGuid(), 1, site, new FillingZoneInput("Z")))
            .Errors[0].ErrorMessage.Should().Be(DomainErrors.Validation.CodeRequired);
    }

    [Fact]
    public async Task La_busqueda_exige_un_filtro_y_su_cursor_solo_vale_para_ella()
    {
        var handler = new SearchFillingSitesQueryHandler(_store.Object, _clock);
        var last = new FillingSitePosition("P1", Guid.NewGuid());
        _store.Setup(s => s.SearchAsync(It.IsAny<FillingSiteFilter>(), It.IsAny<FillingSiteWindow>(), It.IsAny<CancellationToken>())).ReturnsAsync(new FillingSiteRows([], last));
        async Task<string> ErrorOf(SearchFillingSitesQuery query) => (await handler.Handle(query, Ct)).Error;

        (await handler.Handle(new SearchFillingSitesQuery(), Ct)).IsFailure.Should().BeTrue();
        (await ErrorOf(new SearchFillingSitesQuery { Code = "P", Status = "Active" })).Should().Be(ApplicationErrors.Validation.StatusInvalid);
        (await ErrorOf(new SearchFillingSitesQuery { Code = "P", Cursor = "x" })).Should().Be(PartyListErrors.CursorInvalid);
        (await handler.Handle(new SearchFillingSitesQuery { Code = "P", Limit = 0 }, Ct)).IsFailure.Should().BeTrue();

        var first = (await handler.Handle(new SearchFillingSitesQuery { Code = "p", Status = "active" }, Ct)).Value;
        first.HasMore.Should().BeTrue();
        (await ErrorOf(new SearchFillingSitesQuery { Code = "Q", Cursor = first.NextCursor })).Should().Be(PartyListErrors.CursorInvalid);
        (await handler.Handle(new SearchFillingSitesQuery { Code = "P", Status = "active", Cursor = first.NextCursor }, Ct)).IsSuccess.Should().BeTrue();
        _store.Verify(s => s.SearchAsync(
            It.Is<FillingSiteFilter>(f => f.Code == "P" && f.Status!.Equals(FillingSiteStatus.Active)), It.Is<FillingSiteWindow>(w => w.After == last), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task El_lote_va_de_uno_a_cincuenta_y_el_lugar_geografico_existe()
    {
        _store.Setup(s => s.FindAsync(It.IsAny<IReadOnlyCollection<Guid>>(), Today, It.IsAny<CancellationToken>())).ReturnsAsync(new List<FillingSiteDto>());
        var batch = new GetFillingSitesBatchQueryHandler(_store.Object, _clock);
        Guid[] Ids(int count) => [.. Enumerable.Range(0, count).Select(_ => Guid.NewGuid())];

        (await batch.Handle(new GetFillingSitesBatchQuery([]), Ct)).Error.Should().Be(FillingSiteListErrors.IdsRequired);
        (await batch.Handle(new GetFillingSitesBatchQuery(Ids(51)), Ct)).Error.Should().Be(FillingSiteListErrors.TooManyIds);
        (await batch.Handle(new GetFillingSitesBatchQuery(Ids(50)), Ct)).IsSuccess.Should().BeTrue();
        (await new ListFillingSitesByPlaceQueryHandler(_store.Object, _clock).Handle(new ListFillingSitesByPlaceQuery(Guid.NewGuid()), Ct)).Error
            .Should().Be(DomainErrors.Geography.PlaceNotFound);
    }

    [Fact]
    public async Task Los_tipos_inactivos_solo_salen_si_se_piden()
    {
        var store = new Mock<IPartyReadStore>();
        store.Setup(s => s.ListFillingSiteKindsAsync(It.IsAny<CancellationToken>())).ReturnsAsync([new FillingSiteKindDto("A", "A", true), new FillingSiteKindDto("B", "B", false)]);
        var handler = new ListFillingSiteKindsQueryHandler(store.Object);

        (await handler.Handle(new(false), Ct)).Value.Should().ContainSingle();
        (await handler.Handle(new(true), Ct)).Value.Should().HaveCount(2);
    }
}
