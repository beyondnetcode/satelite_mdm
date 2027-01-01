namespace Mdm.Application.Test.Geography;

using FluentAssertions;
using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Geography.Places;
using Mdm.Application.Geography.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;

/// <summary>D-117: qué se comprueba antes de guardar un lugar a mano, en qué orden y qué asiento queda.</summary>
public sealed class GeoPlaceHandlersTest
{
    private static readonly Guid Country = Guid.NewGuid();
    private static readonly PlaceParent Peru = new(Country, PlaceType.Country, PlaceStatus.Active, "PE") { CountryId = Country, Level = 0 };

    private static readonly RegisterPortCommand Paita = new(" pe pai ", " Paita ", Country)
    {
        Functions = ["SEAPORT"],
        UneceStatus = "AI",
        UneceStatusDate = new DateOnly(2025, 1, 1),
        IataCode = " ",
        GeoReference = new PointInput(-5.0812345m, -81.11m, "Locality", "UNECE", null),
        SourceCode = "UNECE",
        Reason = " Aún no publicado ",
    };

    private static readonly RegisterPlaceCommand District = new("AdministrativeDivision", Country, " Alto Purús ")
    {
        CanonicalCode = new CodeRefDto(" ubigeo-inei ", " 26 "),
        SourceCode = "INEI",
    };

    private static readonly RegisterCountryCommand Uruguay = new("UY", "URY", "858") { OfficialName = "Uruguay", SourceCode = "ISO" };

    private readonly Mock<IGeoPlaceRepository> _places = new();
    private readonly Mock<ISourceCatalog> _sources = new();
    private readonly Mock<IUnitOfWork> _unitOfWork = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly List<GeoPlace> _saved = [];
    private readonly GeoPlaceWriter _writer;

    public GeoPlaceHandlersTest()
    {
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        var user = Mock.Of<ICurrentUser>(u => u.ActorId == "bruno");
        _sources.Setup(s => s.ExistsAsync(It.IsIn("UNECE", "ORG", "INEI", "ISO"), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _places.Setup(p => p.GetParentAsync(Country, It.IsAny<CancellationToken>())).ReturnsAsync(Peru);
        _places.Setup(p => p.GetUseAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync(new PlaceUse(false, false));
        _places.Setup(p => p.AddAsync(It.IsAny<GeoPlace>(), "bruno", It.IsAny<CancellationToken>())).Callback((GeoPlace p, string _, CancellationToken _) => _saved.Add(p));
        _places.Setup(p => p.UpdateAsync(It.IsAny<GeoPlace>(), "bruno", It.IsAny<CancellationToken>())).Callback((GeoPlace p, string _, CancellationToken _) => _saved.Add(p));
        _writer = new GeoPlaceWriter(_places.Object, _sources.Object, new GeographyWriter(_unitOfWork.Object, new RequestAudit(user, trail.Object), new(TimeProvider.System)));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<GeographyWritten>> RegisterAsync(RegisterPortCommand command) => new RegisterPortCommandHandler(_writer).Handle(command, Ct);

    private Task<Result<GeographyWritten>> RegisterAsync(RegisterPlaceCommand command) => new RegisterPlaceCommandHandler(_writer).Handle(command, Ct);

    private Task<Result<GeographyWritten>> RegisterAsync(RegisterCountryCommand command) => new RegisterCountryCommandHandler(_writer).Handle(command, Ct);

    /// <summary>Un puerto guardado, en la versión 3.</summary>
    private Guid Stored(PlaceStatus status)
    {
        var port = GeoPlace.RegisterPort(new NewPort("PEPAI", "Paita", new TradeData([TradeFunction.Seaport], UneceStatus.Ai)) { Source = new SourceCitation("UNECE", null) }, Peru).Value;
        _places.Setup(p => p.GetAsync(port.State.Id, It.IsAny<CancellationToken>())).ReturnsAsync(() => GeoPlace.Load(port.State with { Status = status, Version = 3 }));
        return port.State.Id;
    }

    [Fact]
    public async Task Registrar_un_puerto_lo_guarda_normalizado_con_su_motivo_y_con_el_turno_tomado()
    {
        var order = new List<string>();
        _places.Setup(p => p.LockTreeAsync(It.IsAny<CancellationToken>())).Callback(() => order.Add("turno"));
        _places.Setup(p => p.GetParentAsync(Country, It.IsAny<CancellationToken>())).Callback(() => order.Add("padre")).ReturnsAsync(Peru);

        var written = (await RegisterAsync(Paita)).Value;

        order.Should().Equal("turno", "padre");
        var port = _saved.Should().ContainSingle().Subject.State;
        port.Should().Match<GeoPlaceState>(s => s.Id == written.Id && s.Path == "PE/PEPAI" && s.OfficialName == "Paita" && s.Trade!.IataCode == null && s.Point!.Latitude == -5.081234m);
        _audit.Should().ContainSingle(a => a.Action == AuditActions.GeoPortRegistered && a.Reason == "Aún no publicado");
    }

    public static TheoryData<string, RegisterPortCommand> Puertos_mal_escritos() => new()
    {
        { TradeLocationErrors.UnLocodeInvalid, Paita with { UnLocode = " " } },
        { PlaceErrors.OfficialNameInvalid, Paita with { OfficialName = new string('a', 201) } },
        { PlaceErrors.PlainNameInvalid, Paita with { NameWithoutDiacritics = new string('a', 201) } },
        { PlaceErrors.ParentRequired, Paita with { ParentId = null } },
        { PlaceErrors.FunctionsInvalid, Paita with { Functions = null } },
        { PlaceErrors.FunctionsInvalid, Paita with { Functions = ["PUERTO"] } },
        { TradeLocationErrors.UneceStatusInvalid, Paita with { UneceStatus = "ZZ" } },
        { TradeLocationErrors.UneceStatusInvalid, Paita with { UneceStatus = null } },
        { PlaceErrors.IataInvalid, Paita with { IataCode = "LIMA" } },
        { PlaceErrors.StatusDateRequired, Paita with { UneceStatusDate = null } },
        { PlaceErrors.PointInvalid, Paita with { GeoReference = new PointInput(91, 0, "Locality", "UNECE", null) } },
        { PlaceErrors.PointInvalid, Paita with { GeoReference = new PointInput(1, 0, "Cerca", "UNECE", null) } },
        { GeoImportValidation.SourceCodeInvalid, Paita with { SourceCode = null } },
        { GeoImportValidation.SourceVersionInvalid, Paita with { SourceVersion = new string('1', 51) } },
        { GeoImportValidation.ReasonRequired, Paita with { Reason = " " } },
        { DomainErrors.Validation.ReasonTooLong, Paita with { Reason = new string('a', 501) } },
        { GeoImportErrors.SourceUnknown, Paita with { SourceCode = "OTRA" } },
        { SuccessionErrors.ParentNotFound, Paita with { ParentId = Guid.NewGuid() } },
    };

    [Theory]
    [MemberData(nameof(Puertos_mal_escritos))]
    public async Task Un_puerto_mal_escrito_no_se_guarda(string error, RegisterPortCommand command)
    {
        (await RegisterAsync(command)).Error.Should().Be(error);
        _saved.Should().BeEmpty();
        _audit.Should().BeEmpty();
    }

    [Fact]
    public async Task Un_codigo_que_ya_fue_de_otro_lugar_no_se_repite_aunque_llegue_a_la_vez()
    {
        _unitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DuplicateKeyConflictException(DuplicateKeyConflictException.PlacePath));
        (await RegisterAsync(Paita)).Error.Should().Be(SuccessionErrors.CodeDuplicate);

        _saved.Clear();
        _places.Setup(p => p.IsCodeTakenAsync("UN-LOCODE", "PEPAI", It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await RegisterAsync(Paita)).Error.Should().Be(SuccessionErrors.CodeDuplicate);
        _saved.Should().BeEmpty();
    }

    [Fact]
    public async Task Corregir_un_puerto_pide_motivo_y_version_y_repetir_lo_mismo_no_deja_asiento()
    {
        var handler = new ChangePortCommandHandler(_writer);
        var change = new ChangePortCommand(Stored(PlaceStatus.Active), 3) { Functions = ["SEAPORT", "ROAD"], UneceStatus = "AI", Reason = "Lo dice UNECE" };

        (await handler.Handle(change with { Reason = null }, Ct)).Error.Should().Be(GeoImportValidation.ReasonRequired);
        (await handler.Handle(change with { Functions = [] }, Ct)).Error.Should().Be(PlaceErrors.FunctionsInvalid);
        (await handler.Handle(change with { PlaceId = Guid.NewGuid() }, Ct)).Error.Should().Be(DomainErrors.Geography.PlaceNotFound);
        (await handler.Handle(change with { ExpectedVersion = 2, Functions = ["BORDER_CROSSING"] }, Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(change with { Functions = ["BORDER_CROSSING"] }, Ct)).Error.Should().Be(PlaceErrors.FunctionDeprecated);
        (await handler.Handle(change with { Functions = ["SEAPORT"] }, Ct)).Value.Version.Should().Be(3);
        _saved.Should().BeEmpty();
        _audit.Should().BeEmpty();

        (await handler.Handle(change, Ct)).Value.Version.Should().Be(4);
        _audit.Should().ContainSingle(a => a.Action == AuditActions.GeoPortChanged && a.Reason == "Lo dice UNECE");
    }

    [Fact]
    public async Task Desactivar_y_reactivar_miran_lo_que_cuelga_del_lugar_y_de_que_cuelga()
    {
        var deactivate = new DeactivatePlaceCommandHandler(_writer);
        var reactivate = new ReactivatePlaceCommandHandler(_writer);
        var (active, inactive) = (Stored(PlaceStatus.Active), Stored(PlaceStatus.Inactive));

        (await deactivate.Handle(new DeactivatePlaceCommand(active, 3, new string('a', 501)), Ct)).Error.Should().Be(DomainErrors.Validation.ReasonTooLong);
        (await reactivate.Handle(new ReactivatePlaceCommand(inactive, 3, new string('a', 501)), Ct)).Error.Should().Be(DomainErrors.Validation.ReasonTooLong);
        (await deactivate.Handle(new DeactivatePlaceCommand(active, 3, " "), Ct)).Value.Version.Should().Be(4);
        (await reactivate.Handle(new ReactivatePlaceCommand(inactive, 3, "Reabre"), Ct)).Value.Version.Should().Be(4);
        _audit.Select(a => (a.Action, a.Reason)).Should().Equal((AuditActions.GeoPlaceDeactivated, null), (AuditActions.GeoPlaceReactivated, "Reabre"));

        _places.Setup(p => p.GetUseAsync(active, It.IsAny<CancellationToken>())).ReturnsAsync(new PlaceUse(true, false));
        _places.Setup(p => p.GetParentAsync(Country, It.IsAny<CancellationToken>())).ReturnsAsync(Peru with { Status = PlaceStatus.Inactive });
        (await deactivate.Handle(new DeactivatePlaceCommand(active, 3, null), Ct)).Error.Should().Be(SuccessionErrors.HasChildren);
        (await reactivate.Handle(new ReactivatePlaceCommand(inactive, 3, null), Ct)).Error.Should().Be(SuccessionErrors.ParentInactive);
    }

    private void KnowsUbigeo()
    {
        var scheme = new PlaceScheme("UBIGEO-INEI", "^[0-9]{2}$", CodePrefixRule.ParentValue) { AppliesTo = [PlaceType.AdministrativeDivision] };
        _places.Setup(p => p.GetNextLevelAsync(Peru, It.IsAny<CancellationToken>())).ReturnsAsync(new LevelFacts(true) { SchemeCode = "UBIGEO-INEI" });
        _places.Setup(p => p.GetCodeFactsAsync(It.IsAny<SuccessionCode>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(new NewCodeFacts(scheme));
        _places.Setup(p => p.GetSiblingsAsync(Country, It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(new SiblingFacts(false, []));
    }

    [Fact]
    public async Task Registrar_una_division_y_una_localidad_normaliza_lo_que_llega_y_deja_su_asiento()
    {
        KnowsUbigeo();

        (await RegisterAsync(District)).IsSuccess.Should().BeTrue();
        (await RegisterAsync(District with { Type = "Locality", CanonicalCode = null, LanguageCode = "qu" })).IsSuccess.Should().BeTrue();

        _saved.Select(p => p.State.Path).Should().Equal("PE/26", "PE/ALTO-PURUS");
        _saved.Select(p => p.State.Names[0].LanguageCode).Should().Equal("es", "qu");
        _audit.Should().HaveCount(2).And.OnlyContain(a => a.Action == AuditActions.GeoPlaceRegistered && a.ActorId == "bruno");
        (await RegisterAsync(District with { Type = "Locality" })).Error.Should().Be(PlaceErrors.SchemeNotApplicable);
        (await RegisterAsync(District with { ParentId = Guid.NewGuid() })).Error.Should().Be(SuccessionErrors.ParentNotFound);
    }

    public static TheoryData<string, RegisterPlaceCommand> Lugares_mal_escritos() => new()
    {
        { PlaceErrors.PlaceTypeInvalid, District with { Type = "TradeLocation" } },
        { PlaceErrors.ParentRequired, District with { ParentId = null } },
        { PlaceErrors.CanonicalCodeRequired, District with { CanonicalCode = null } },
        { PlaceErrors.CanonicalCodeRequired, District with { CanonicalCode = new CodeRefDto("UBIGEO-INEI", " ") } },
        { PlaceErrors.OfficialNameInvalid, District with { OfficialName = " " } },
        { PlaceNameErrors.LanguageInvalid, District with { LanguageCode = "español" } },
        { GeoImportValidation.SourceCodeInvalid, District with { SourceCode = null } },
        { GeoImportErrors.SourceUnknown, District with { SourceCode = "OTRA" } },
    };

    [Theory]
    [MemberData(nameof(Lugares_mal_escritos))]
    public async Task Un_lugar_mal_escrito_no_se_guarda(string error, RegisterPlaceCommand command)
    {
        (await RegisterAsync(command)).Error.Should().Be(error);
        _saved.Should().BeEmpty();
    }

    public static TheoryData<string, RegisterCountryCommand> Paises_mal_escritos() => new()
    {
        { PlaceErrors.Alpha2Invalid, Uruguay with { Alpha2 = "uy" } },
        { PlaceErrors.Alpha3Invalid, Uruguay with { Alpha3 = "UR" } },
        { PlaceErrors.NumericInvalid, Uruguay with { Numeric = "85A" } },
        { PlaceErrors.OfficialNameInvalid, Uruguay with { OfficialName = null } },
        { PlaceErrors.EnglishNameInvalid, Uruguay with { EnglishName = new string('a', 201) } },
        { GeoImportValidation.SourceCodeInvalid, Uruguay with { SourceCode = " " } },
        { SuccessionErrors.CodeInvalidFormat, Uruguay with { Alpha2 = "ZZ" } },
    };

    [Theory]
    [MemberData(nameof(Paises_mal_escritos))]
    public async Task Un_pais_mal_escrito_o_que_ISO_no_conoce_no_se_guarda(string error, RegisterCountryCommand command)
    {
        (await RegisterAsync(command)).Error.Should().Be(error);
        _saved.Should().BeEmpty();
    }

    [Fact]
    public async Task Un_pais_se_registra_si_ninguno_de_sus_tres_codigos_esta_tomado()
    {
        _places.Setup(p => p.IsCodeTakenAsync(CountryCodes.Numeric, "858", It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await RegisterAsync(Uruguay)).Error.Should().Be(SuccessionErrors.CodeDuplicate);

        (await RegisterAsync(Uruguay with { Numeric = "859", EnglishName = " " })).Value.Version.Should().Be(1);
        _saved.Should().ContainSingle(p => p.State.Path == "UY" && p.State.EnglishName == null);
        _audit.Should().ContainSingle(a => a.Action == AuditActions.GeoCountryRegistered);
    }

    [Fact]
    public async Task Mover_pide_padre_y_motivo_y_un_puerto_no_se_mueve()
    {
        var handler = new MovePlaceCommandHandler(_writer);
        var port = Stored(PlaceStatus.Active);
        _places.Setup(p => p.GetMoveFactsAsync(port, Country, It.IsAny<CancellationToken>())).ReturnsAsync(new MoveFacts(false, false));

        (await handler.Handle(new MovePlaceCommand(port, 3, null, "x"), Ct)).Error.Should().Be(PlaceErrors.NewParentRequired);
        (await handler.Handle(new MovePlaceCommand(port, 3, Country, null), Ct)).Error.Should().Be(GeoImportValidation.ReasonRequired);
        (await handler.Handle(new MovePlaceCommand(port, 3, Country, "x"), Ct)).Error.Should().Be(SuccessionErrors.ParentLevelInvalid);
    }

    [Fact]
    public async Task Anadir_un_codigo_devuelve_el_suyo_y_exige_esquema_valor_y_fuente()
    {
        var handler = new AddPlaceCodeCommandHandler(_writer);
        var command = new AddPlaceCodeCommand(Stored(PlaceStatus.Active), 3, new CodeRefDto("otro", "pe-1")) { SourceCode = "ORG" };
        var scheme = new PlaceScheme("OTRO", "^PE-[0-9]$", CodePrefixRule.CountryAlpha2) { AppliesTo = [PlaceType.TradeLocation] };
        _places.Setup(p => p.GetCodeFactsAsync(new SuccessionCode("OTRO", "PE-1"), Country, It.IsAny<CancellationToken>())).ReturnsAsync(new NewCodeFacts(scheme));

        (await handler.Handle(command with { Code = new CodeRefDto("", "x") }, Ct)).Error.Should().Be(PlaceErrors.SchemeCodeRequired);
        (await handler.Handle(command with { Code = new CodeRefDto("x", " ") }, Ct)).Error.Should().Be(PlaceErrors.CodeValueRequired);
        (await handler.Handle(command with { SourceCode = null }, Ct)).Error.Should().Be(GeoImportValidation.SourceCodeInvalid);
        (await handler.Handle(command with { SourceCode = "OTRA" }, Ct)).Error.Should().Be(GeoImportErrors.SourceUnknown);

        var written = (await handler.Handle(command, Ct)).Value;
        written.Version.Should().Be(4);
        _saved.Should().ContainSingle().Which.State.Codes.Should().Contain(c => c.Id == written.Id && c.Value == "PE-1");
        _audit.Should().ContainSingle(a => a.Action == AuditActions.GeoPlaceCodeAdded);
    }
}
