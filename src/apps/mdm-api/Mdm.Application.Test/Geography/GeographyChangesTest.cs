namespace Mdm.Application.Test.Geography;

using FluentAssertions;
using Moq;
using Mdm.Application.Common;
using Mdm.Application.Geography;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Geography.Names;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Geography.Successions;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>Nombres, sucesiones y zonas postales: qué se admite, qué llega al puerto y qué asiento queda.</summary>
public sealed class GeographyChangesTest
{
    private static readonly Guid A = Guid.NewGuid();
    private static readonly Guid B = Guid.NewGuid();
    private static readonly Guid Country = Guid.NewGuid();
    private static readonly DateOnly Effective = new(2027, 1, 1);
    private static readonly PlaceNameEntry Official = new(Guid.NewGuid(), "Miraflorez", "es", PlaceNameKind.Official) { SourceCode = "INEI" };

    private readonly Mock<ISuccessionRepository> _successions = new();
    private readonly Mock<ISuccessionReadStore> _store = new();
    private readonly Mock<IPlaceNameRepository> _places = new();
    private readonly Mock<IPostalZoneRepository> _zones = new();
    private readonly Mock<IPostalZoneReadStore> _zoneStore = new();
    private readonly Mock<ISourceCatalog> _sources = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly GeographyWriter _writer;

    public GeographyChangesTest()
    {
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        _user.SetupGet(u => u.ActorId).Returns("bruno");
        _writer = new GeographyWriter(Mock.Of<IUnitOfWork>(), new RequestAudit(_user.Object, trail.Object), TimeProvider.System);
        _sources.Setup(s => s.ExistsAsync("ORG", It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _successions.Setup(s => s.DescribeAsync(It.IsAny<SuccessionState>(), It.IsAny<CancellationToken>())).ReturnsAsync(new SuccessionFacts(
            new[] { A, B }.ToDictionary(id => id, id => new PlaceFacts(id, PlaceType.AdministrativeDivision, PlaceStatus.Active, Country) { Level = 3 }), null));
        _store.Setup(s => s.ExistsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _places.Setup(p => p.GetAsync(A, It.IsAny<CancellationToken>())).ReturnsAsync(() => PlaceNames.Load(
            new PlaceNamesState(A, PlaceType.AdministrativeDivision, PlaceStatus.Active, 3) { OfficialName = Official.Name, Names = [Official] }));
        _zones.Setup(z => z.GetPolicyAsync("PE", It.IsAny<CancellationToken>())).ReturnsAsync(new PostalPolicy(true, "^[0-9]{5}$"));
        _zones.Setup(z => z.GetPlacesAsync(It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((IReadOnlyList<Guid> ids, CancellationToken _) => [.. ids.Select(id => new PostalPlace(id, "PE", PlaceStatus.Active))]);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static readonly ProposeSuccessionCommand Merge = new("Merge", " Ley 1 ", Effective, [new(A, "Predecessor") { Continues = false }, new(B, "Predecessor") { Continues = true }]);

    private Task<Result<GeographyWritten>> ProposeAsync(ProposeSuccessionCommand command) =>
        new ProposeSuccessionCommandHandler(_successions.Object, _writer).Handle(command, Ct);

    private Succession Stored(string proposer = "ana", bool isApproved = false)
    {
        var succession = Succession.Propose(
            new SuccessionState(Guid.NewGuid(), SuccessionType.Merge, SuccessionStatus.Proposed, 0)
            {
                LegalAct = "Ley 1",
                EffectiveOn = Effective,
                ProposedBy = proposer,
                Participants = [new(Guid.NewGuid(), A, ParticipantRole.Predecessor) { Continues = false }, new(Guid.NewGuid(), B, ParticipantRole.Predecessor) { Continues = true }],
            },
            _successions.Object.DescribeAsync(null!, Ct).Result).Value;
        if (isApproved)
        {
            succession.Approve(new SuccessionDecision("carla", DateTimeOffset.UtcNow, null), _successions.Object.DescribeAsync(null!, Ct).Result).IsSuccess.Should().BeTrue();
        }

        _successions.Setup(s => s.GetAsync(succession.SuccessionId, It.IsAny<CancellationToken>())).ReturnsAsync(succession);
        return succession;
    }

    [Fact]
    public async Task Proponer_guarda_la_sucesion_con_quien_la_propone_y_su_asiento()
    {
        Succession? added = null;
        _successions.Setup(s => s.AddAsync(It.IsAny<Succession>(), It.IsAny<CancellationToken>())).Callback((Succession s, CancellationToken _) => added = s);

        var result = await ProposeAsync(Merge);

        result.Value.Version.Should().Be(1);
        added!.State.Should().Match<SuccessionState>(s => s.ProposedBy == "bruno" && s.LegalAct == "Ley 1" && s.Participants.Count == 2);
        _audit.Should().ContainSingle(a => a.Action == AuditActions.GeoSuccessionProposed);
    }

    public static TheoryData<string, ProposeSuccessionCommand> Propuestas_mal_escritas() => new()
    {
        { SuccessionErrors.TypeInvalid, Merge with { Type = "Fusion" } },
        { SuccessionErrors.LegalActInvalid, Merge with { LegalAct = " " } },
        { SuccessionErrors.EffectiveOnRequired, Merge with { EffectiveOn = null } },
        { SuccessionErrors.NoteTooLong, Merge with { Note = new string('a', 501) } },
        { SuccessionErrors.ParticipantsCountInvalid, Merge with { Participants = [] } },
        { DomainErrors.Validation.IdRequired, Merge with { Participants = [new(null, "Subject")] } },
        { SuccessionErrors.RoleInvalid, Merge with { Participants = [new(A, "Otro")] } },
        { PlaceNameErrors.NameInvalid, Merge with { Participants = [new(A, "Subject") { NewOfficialName = " " }] } },
        { SuccessionErrors.CodeInvalidFormat, Merge with { Participants = [new(A, "Subject") { NewCode = new CodeRefDto("UBIGEO-INEI", " ") }] } },
        { SuccessionErrors.ParticipantsInvalid, Merge with { Type = "Split" } },
    };

    [Theory]
    [MemberData(nameof(Propuestas_mal_escritas))]
    public async Task Una_propuesta_mal_escrita_no_se_guarda(string error, ProposeSuccessionCommand command)
    {
        (await ProposeAsync(command)).Error.Should().Be(error);
        _successions.Verify(s => s.AddAsync(It.IsAny<Succession>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Aprobar_devuelve_las_direcciones_propias_y_solo_el_numero_de_las_ajenas()
    {
        var succession = Stored();
        var address = new AffectedAddressDto(Guid.NewGuid(), "Location", A, [B], "Pending") { Code = "ALM-1", Version = 1 };
        _store.Setup(s => s.ListAffectedAsync(It.IsAny<(Guid, AddressReviewStatus?)>(), It.IsAny<StoreSlice<AddressPosition>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StorePage<AffectedAddressDto, AddressPosition>([address], null));
        _store.Setup(s => s.CountAffectedAsync(succession.SuccessionId, It.IsAny<CancellationToken>())).ReturnsAsync((1, 7));
        var handler = new ApproveSuccessionCommandHandler(new SuccessionReviewer(_successions.Object, _writer), _successions.Object, _store.Object);

        (await handler.Handle(new ApproveSuccessionCommand(succession.SuccessionId, 1, new string('a', 501)), Ct)).Error.Should().Be(DomainErrors.Validation.ReasonTooLong);
        (await handler.Handle(new ApproveSuccessionCommand(succession.SuccessionId, 9, null), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(new ApproveSuccessionCommand(Guid.NewGuid(), 1, null), Ct)).Error.Should().Be(SuccessionErrors.NotFound);
        var approved = (await handler.Handle(new ApproveSuccessionCommand(succession.SuccessionId, 1, "Revisado"), Ct)).Value;

        approved.Should().Match<SuccessionApprovalDto>(a => a.TotalCount == 1 && a.OtherTenantsCount == 7 && a.Version == 2 && a.Status == "Approved");
        approved.Affected.Items.Should().Equal(address);
        _successions.Verify(s => s.AddReviewAsync(It.IsAny<AddressReview>(), It.IsAny<CancellationToken>()), Times.Never, "aprobar no decide sobre ninguna dirección");
    }

    [Fact]
    public async Task Rechazar_pide_motivo_y_otra_persona_y_reintentar_un_lugar_en_fallo()
    {
        var reviewer = new SuccessionReviewer(_successions.Object, _writer);
        var reject = new RejectSuccessionCommandHandler(reviewer);
        var own = Stored("bruno");

        (await reject.Handle(new RejectSuccessionCommand(own.SuccessionId, 1, " "), Ct)).Error.Should().Be(GeoImportValidation.ReasonRequired);
        (await reject.Handle(new RejectSuccessionCommand(own.SuccessionId, 1, "No procede"), Ct)).Error.Should().Be(SuccessionErrors.SameActor);
        (await reject.Handle(new RejectSuccessionCommand(Stored().SuccessionId, 1, "No procede"), Ct)).Value.Version.Should().Be(2);

        var failed = Stored(isApproved: true);
        var participant = failed.State.Participants[0].Id;
        var retry = new RetryParticipantCommandHandler(reviewer);
        (await retry.Handle(new RetryParticipantCommand(failed.SuccessionId, 2, participant), Ct)).Error.Should().Be(SuccessionErrors.ParticipantNotFailed);
        failed.MarkFailed(participant, (SuccessionErrors.HasChildren, true), DateTimeOffset.UtcNow);
        (await retry.Handle(new RetryParticipantCommand(failed.SuccessionId, 3, participant) { Reason = "Ya no tiene" }, Ct)).Value.Version.Should().Be(4);
        (await retry.Handle(new RetryParticipantCommand(failed.SuccessionId, 4, participant) { Reason = new string('a', 501) }, Ct)).Error.Should().Be(DomainErrors.Validation.ReasonTooLong);
    }

    [Fact]
    public async Task Decidir_sobre_una_direccion_solo_anota_la_decision()
    {
        var succession = Stored(isApproved: true);
        var review = Guid.NewGuid();
        var address = new AffectedAddressDto(review, "Establishment", A, [B], "Pending") { Code = "S1", Version = 1 };
        _store.Setup(s => s.FindAffectedAsync(succession.SuccessionId, review, It.IsAny<CancellationToken>())).ReturnsAsync(() => address);
        AddressReview? added = null;
        _successions.Setup(s => s.AddReviewAsync(It.IsAny<AddressReview>(), It.IsAny<CancellationToken>())).Callback((AddressReview r, CancellationToken _) => added = r);
        var handler = new ResolveAffectedAddressCommandHandler(_successions.Object, _store.Object, _writer);
        var command = new ResolveAffectedAddressCommand(succession.SuccessionId, review, 1) { Decision = "Reassign", TargetPlaceId = B, Reason = " Ley " };

        (await handler.Handle(command with { Decision = "Mover" }, Ct)).Error.Should().Be(SuccessionErrors.DecisionInvalid);
        (await handler.Handle(command with { SuccessionId = Guid.NewGuid() }, Ct)).Error.Should().Be(SuccessionErrors.NotFound);
        (await handler.Handle(command with { ReviewId = Guid.NewGuid() }, Ct)).Error.Should().Be(SuccessionErrors.ReviewNotFound);
        (await handler.Handle(command with { ExpectedVersion = 2 }, Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(command with { TargetPlaceId = A }, Ct)).Error.Should().Be(SuccessionErrors.TargetInvalid);
        (await handler.Handle(command, Ct)).Value.Should().Be(new GeographyWritten(review, 2));

        added.Should().Match<AddressReview>(r => r.TargetPlaceId == B && r.ResolvedBy == "bruno" && r.Reason == "Ley" && r.OwnerType == AddressOwnerType.Establishment);
        _successions.Verify(s => s.UpdateAsync(It.IsAny<Succession>(), It.IsAny<CancellationToken>()), Times.Never);
        address = address with { Version = 2 };
        (await handler.Handle(command with { ExpectedVersion = 2 }, Ct)).Error.Should().Be(SuccessionErrors.AlreadyResolved);
    }

    public static TheoryData<string?, ListSuccessionsQuery> Listas() => new()
    {
        { PartyListErrors.FilterRequired, new() },
        { PartyListErrors.FilterRequired, new() { Status = "Applied" } },
        { PartyListErrors.FilterRequired, new() { EffectiveFrom = Effective } },
        { SuccessionListErrors.RangeExceeded, new() { EffectiveFrom = Effective, EffectiveTo = Effective.AddDays(31) } },
        { PartyErrors.Validation.DateInvalid, new() { PlaceId = A, EffectiveFrom = Effective, EffectiveTo = Effective.AddDays(-1) } },
        { ApplicationErrors.Validation.StatusInvalid, new() { Status = "X" } },
        { SuccessionErrors.TypeInvalid, new() { PlaceId = A, Type = "X" } },
        { PartyListErrors.CursorInvalid, new() { PlaceId = A, Cursor = "x" } },
        { null, new() { Status = "Proposed" } },
        { null, new() { PlaceId = A } },
        { null, new() { EffectiveFrom = Effective, EffectiveTo = Effective.AddDays(30) } },
    };

    [Theory]
    [MemberData(nameof(Listas))]
    public async Task La_lista_exige_un_filtro_que_la_acote(string? error, ListSuccessionsQuery query)
    {
        _store.Setup(s => s.ListAsync(It.IsAny<SuccessionFilter>(), It.IsAny<StoreSlice<SuccessionPosition>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StorePage<SuccessionSummaryDto, SuccessionPosition>([], null));

        var result = await new ListSuccessionsQueryHandler(_store.Object).Handle(query, Ct);

        (result.IsFailure ? result.Error : null).Should().Be(error);
    }

    [Fact]
    public async Task Las_direcciones_de_una_sucesion_que_no_existe_o_con_un_estado_desconocido_no_se_listan()
    {
        var handler = new ListAffectedAddressesQueryHandler(_store.Object);
        (await handler.Handle(new ListAffectedAddressesQuery(A) { ReviewStatus = "X" }, Ct)).Error.Should().Be(SuccessionErrors.ReviewStatusInvalid);
        _store.Setup(s => s.ExistsAsync(A, It.IsAny<CancellationToken>())).ReturnsAsync(false);
        (await handler.Handle(new ListAffectedAddressesQuery(A), Ct)).Error.Should().Be(SuccessionErrors.NotFound);
        (await new GetSuccessionQueryHandler(_store.Object).Handle(new GetSuccessionQuery(A), Ct)).Error.Should().Be(SuccessionErrors.NotFound);
    }

    [Fact]
    public async Task Corregir_un_nombre_pide_motivo_y_repetirlo_no_escribe()
    {
        var handler = new CorrectOfficialNameCommandHandler(new PlaceNameWriter(_places.Object, _writer));
        var command = new CorrectOfficialNameCommand(A, 3, "es", "Miraflores") { Reason = "Error de la fuente" };

        (await handler.Handle(command with { Reason = null }, Ct)).Error.Should().Be(GeoImportValidation.ReasonRequired);
        (await handler.Handle(command with { LanguageCode = "ES" }, Ct)).Error.Should().Be(PlaceNameErrors.LanguageInvalid);
        (await handler.Handle(command with { OfficialName = "" }, Ct)).Error.Should().Be(PlaceNameErrors.NameInvalid);
        (await handler.Handle(command with { PlaceId = B }, Ct)).Error.Should().Be(DomainErrors.Geography.PlaceNotFound);
        (await handler.Handle(command with { ExpectedVersion = 2 }, Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(command with { OfficialName = Official.Name }, Ct)).Value.Version.Should().Be(3);
        _audit.Should().BeEmpty();

        (await handler.Handle(command, Ct)).Value.Version.Should().Be(4);
        _places.Verify(p => p.UpdateAsync(It.IsAny<PlaceNames>(), "bruno", It.IsAny<CancellationToken>()), Times.Once);
        _audit.Should().ContainSingle(a => a.Action == AuditActions.GeoPlaceNameCorrected && a.Reason == "Error de la fuente");
    }

    [Fact]
    public async Task Anadir_un_nombre_pide_clase_y_fuente_conocidas_y_vencerlo_lo_encuentra()
    {
        var writer = new PlaceNameWriter(_places.Object, _writer);
        var add = new AddPlaceNameCommandHandler(writer, _sources.Object);
        var input = new PlaceNameInput("Miraflores de Lima", "es", "Alternative") { SourceCode = "ORG" };
        Task<Result<GeographyWritten>> AddAsync(PlaceNameInput name) => add.Handle(new AddPlaceNameCommand(A, 3, name), Ct);

        (await AddAsync(input with { Kind = "Official" })).Error.Should().Be(PlaceNameErrors.KindInvalid);
        (await AddAsync(input with { SourceCode = null })).Error.Should().Be(GeoImportValidation.SourceCodeInvalid);
        (await AddAsync(input with { SourceVersion = new string('1', 51) })).Error.Should().Be(GeoImportValidation.SourceVersionInvalid);
        (await AddAsync(input with { SourceCode = "NADIE" })).Error.Should().Be(GeoImportErrors.SourceUnknown);
        var added = (await AddAsync(input)).Value;
        added.Version.Should().Be(4);
        added.Id.Should().NotBe(A, "el identificador es el del nombre");
        (await new ExpirePlaceNameCommandHandler(writer).Handle(new ExpirePlaceNameCommand(A, 3, Official.Id), Ct)).Error.Should().Be(PlaceNameErrors.OfficialNotExpirable);
    }

    private static readonly RegisterPostalZoneCommand Zone = new("PE", " 15074 ", [A], "ORG");

    public static TheoryData<string, RegisterPostalZoneCommand> Zonas_mal_escritas() => new()
    {
        { PartyErrors.Validation.CountryCodeInvalid, Zone with { CountryCode = "peru" } },
        { PostalZoneErrors.CodeInvalid, Zone with { Code = " " } },
        { PostalZoneErrors.PlacesInvalid, Zone with { PlaceIds = null } },
        { GeoImportValidation.SourceCodeInvalid, Zone with { SourceCode = " " } },
        { GeoImportErrors.SourceUnknown, Zone with { SourceCode = "NADIE" } },
        { PostalZoneErrors.InvalidFormat, Zone with { Code = "1507" } },
        { PostalZoneErrors.NotUsedByCountry, Zone with { CountryCode = "BO" } },
    };

    [Theory]
    [MemberData(nameof(Zonas_mal_escritas))]
    public async Task Una_zona_mal_escrita_no_se_guarda(string error, RegisterPostalZoneCommand command) =>
        (await new RegisterPostalZoneCommandHandler(_zones.Object, _sources.Object, _writer).Handle(command, Ct)).Error.Should().Be(error);

    [Fact]
    public async Task Una_zona_se_registra_una_vez_cambia_de_lugares_y_se_vence()
    {
        PostalZone? added = null;
        _zones.Setup(z => z.AddAsync(It.IsAny<PostalZone>(), "bruno", It.IsAny<CancellationToken>())).Callback((PostalZone z, string _, CancellationToken _) => added = z);
        var register = new RegisterPostalZoneCommandHandler(_zones.Object, _sources.Object, _writer);
        (await register.Handle(Zone, Ct)).Value.Version.Should().Be(1);
        added!.State.Should().Match<PostalZoneState>(s => s.Code == "15074" && s.ValidFrom == _writer.Today);
        _zones.Setup(z => z.CodeExistsAsync("PE", "15074", It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await register.Handle(Zone, Ct)).Error.Should().Be(PostalZoneErrors.CodeDuplicate);

        var id = added.State.Id;
        _zones.Setup(z => z.GetAsync(id, It.IsAny<CancellationToken>())).ReturnsAsync(added);
        var writer = new PostalZoneWriter(_zones.Object, _writer);
        var replace = new ReplacePostalZonePlacesCommandHandler(writer, _zones.Object);
        (await replace.Handle(new ReplacePostalZonePlacesCommand(id, 1, [A, A]), Ct)).Error.Should().Be(PostalZoneErrors.PlacesInvalid);
        (await replace.Handle(new ReplacePostalZonePlacesCommand(id, 7, [B]), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await replace.Handle(new ReplacePostalZonePlacesCommand(A, 1, [B]), Ct)).Error.Should().Be(PostalZoneErrors.NotFound);
        (await replace.Handle(new ReplacePostalZonePlacesCommand(id, 1, [B]), Ct)).Value.Version.Should().Be(2);
        var expired = await new ExpirePostalZoneCommandHandler(writer).Handle(new ExpirePostalZoneCommand(id, 2) { Reason = "Retirada" }, Ct);
        expired.Value.Version.Should().Be(3);
        added.State.ValidTo.Should().Be(_writer.Today);
    }

    [Fact]
    public async Task La_lista_de_zonas_exige_pais_lugar_o_tres_caracteres()
    {
        PostalZoneFilter? asked = null;
        _zoneStore.Setup(z => z.ListAsync(It.IsAny<PostalZoneFilter>(), It.IsAny<StoreSlice<PlacePosition>>(), It.IsAny<CancellationToken>()))
            .Callback((PostalZoneFilter f, StoreSlice<PlacePosition> _, CancellationToken _) => asked = f)
            .ReturnsAsync(new StorePage<PostalZoneDto, PlacePosition>([], null));
        var handler = new ListPostalZonesQueryHandler(_zoneStore.Object, TimeProvider.System);

        (await handler.Handle(new ListPostalZonesQuery(), Ct)).Error.Should().Be(PartyListErrors.FilterRequired);
        (await handler.Handle(new ListPostalZonesQuery { Code = "15" }, Ct)).Error.Should().Be(PartyListErrors.FilterRequired);
        (await handler.Handle(new ListPostalZonesQuery { Code = new string('1', 21) }, Ct)).Error.Should().Be(PostalZoneErrors.CodeInvalid);
        (await handler.Handle(new ListPostalZonesQuery { CountryCode = "PE", Cursor = "x" }, Ct)).Error.Should().Be(PartyListErrors.CursorInvalid);
        (await handler.Handle(new ListPostalZonesQuery { Code = "150", CurrentOnly = true }, Ct)).IsSuccess.Should().BeTrue();
        asked.Should().Match<PostalZoneFilter>(f => f.CodePrefix == "150" && f.CurrentOnly);
        (await new GetPostalZoneQueryHandler(_zoneStore.Object, TimeProvider.System).Handle(new GetPostalZoneQuery(A), Ct)).Error.Should().Be(PostalZoneErrors.NotFound);
    }
}
