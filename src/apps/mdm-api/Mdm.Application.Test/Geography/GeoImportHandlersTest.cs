namespace Mdm.Application.Test.Geography;

using System.Text;
using FluentAssertions;
using Moq;
using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.Commands;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Geography.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>Subir, revisar y buscar: qué se admite, qué llega al puerto y qué asiento queda.</summary>
public sealed class GeoImportHandlersTest
{
    private static readonly byte[] Csv = Encoding.UTF8.GetBytes(",PE,CLL,Callao,Callao,CAL,AI,1--4----,0401,,1203S 07709W,\n");
    private static readonly ImportMetadataInput Metadata = new("UNECE", " 2026-1 ", new DateOnly(2026, 6, 1), "UNLOCODE_CSV", null);
    private static readonly Guid Id = Guid.NewGuid();

    private readonly Mock<IGeoImportRepository> _imports = new();
    private readonly Mock<IUnitOfWork> _unitOfWork = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<ITradeLocationReadStore> _ports = new();
    private readonly Mock<IGeoImportReadStore> _store = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly RequestAudit _requestAudit;
    private GeoImport? _added;
    private GeoImport _batch = Batch(pending: 0);

    public GeoImportHandlersTest()
    {
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        _user.SetupGet(u => u.ActorId).Returns("bruno");
        _requestAudit = new RequestAudit(_user.Object, trail.Object);
        _imports.Setup(i => i.SourceExistsAsync("UNECE", It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _imports.Setup(i => i.ListEarlierAsync("UNECE", It.IsAny<byte[]>(), It.IsAny<CancellationToken>())).ReturnsAsync([]);
        _imports.Setup(i => i.AddAsync(It.IsAny<GeoImport>(), It.IsAny<CancellationToken>())).Callback((GeoImport n, CancellationToken _) => _added = n);
        _imports.Setup(i => i.GetAsync(Id, It.IsAny<CancellationToken>())).ReturnsAsync(() => _batch);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private GeoImportReviewer Reviewer => new(_imports.Object, _unitOfWork.Object, _requestAudit, TimeProvider.System);

    private static GeoImport Batch(int pending, ImportStatus? status = null) =>
        GeoImport.Load(new GeoImportState(Id, status ?? ImportStatus.ReadyForReview, "ana", 5) { PendingDecisions = pending });

    private Task<Result<ImportAcceptedDto>> UploadAsync(ImportMetadataInput metadata, byte[]? content = null) =>
        new UploadGeoImportCommandHandler(_imports.Object, _unitOfWork.Object, _requestAudit).Handle(new UploadGeoImportCommand("unlocode.csv", content ?? Csv, metadata), Ct);

    [Fact]
    public async Task Subir_guarda_el_archivo_tal_cual_con_quien_lo_sube_y_su_asiento()
    {
        var result = await UploadAsync(Metadata);

        result.Value.Should().Match<ImportAcceptedDto>(a => a.Status == "Received" && a.Version == 1);
        _added!.State.Should().Match<GeoImportState>(s => s.UploadedBy == "bruno" && s.Status == ImportStatus.Received && s.Version == 1);
        _added.Submitted.Should().Match<ImportUpload>(u => u.SourceVersion == "2026-1" && u.File.Content == Csv && u.File.Sha256.Length == 32);
        _audit.Should().ContainSingle(a => a.Action == AuditActions.GeoImportUploaded);
    }

    public static TheoryData<ImportMetadataInput, string> Rechazadas() => new()
    {
        { Metadata with { SourceCode = " " }, GeoImportValidation.SourceCodeInvalid },
        { Metadata with { SourceVersion = null }, GeoImportValidation.SourceVersionInvalid },
        { Metadata with { DataCutoffDate = null }, GeoImportValidation.CutoffDateInvalid },
        { Metadata with { Format = "XLSX" }, GeoImportValidation.FormatInvalid },
        { Metadata with { CountryCode = "peru" }, PartyErrors.Validation.CountryCodeInvalid },
        { Metadata with { SourceCode = "OTRA" }, GeoImportErrors.SourceUnknown },
        { Metadata with { Format = "UBIGEO_INEI_CSV" }, GeoImportErrors.FileUnsupported },
    };

    [Theory]
    [MemberData(nameof(Rechazadas))]
    public async Task Una_subida_mal_descrita_no_se_guarda(ImportMetadataInput metadata, string error)
    {
        (await UploadAsync(metadata)).Error.Should().Be(error);
        _added.Should().BeNull();
    }

    [Fact]
    public async Task Un_archivo_vacio_ilegible_o_repetido_no_se_guarda()
    {
        (await UploadAsync(Metadata, [])).Error.Should().Be(GeoImportValidation.FileRequired);
        (await UploadAsync(Metadata, Encoding.UTF8.GetBytes("hola"))).Error.Should().Be(GeoImportErrors.FileUnsupported);
        Earlier([Same()]);
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile);
        _added.Should().BeNull();
    }

    private static EarlierImport Same(int day = 1, string? country = null) => new(Guid.NewGuid(), IsSameFile: true, IsFinished: true)
    {
        DataCutoffDate = Metadata.DataCutoffDate!.Value,
        UploadedAt = new DateTimeOffset(2026, 7, day, 0, 0, 0, TimeSpan.Zero),
        CountryCode = country,
    };

    /// <summary>Los lotes anteriores. Los de la lista son los que dejaron fuera la única línea del archivo.</summary>
    private void Earlier(EarlierImport[] imports, params EarlierImport[] unloaded)
    {
        _imports.Setup(i => i.ListEarlierAsync("UNECE", It.IsAny<byte[]>(), It.IsAny<CancellationToken>())).ReturnsAsync(imports);
        _imports.Setup(i => i.ListUnloadedLinesAsync(It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(unloaded.ToDictionary(i => i.Id, IReadOnlyList<UnloadedLine> (_) => [new UnloadedLine(1, IsWholeCountry: false)]));
        _imports.Setup(i => i.ListActiveCountriesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new HashSet<string> { "PE", "CL" });
        HasPort(null);
    }

    /// <summary>Lo que MDM ya tiene del único puerto del archivo.</summary>
    private void HasPort(KnownPort? port) => _imports.Setup(i => i.ListPortsAsync(It.IsAny<IReadOnlyCollection<string>>(), It.IsAny<CancellationToken>()))
        .ReturnsAsync(port is null ? new Dictionary<string, KnownPort>() : new Dictionary<string, KnownPort> { [port.Port.Code] = port });

    [Fact]
    public async Task Un_archivo_ya_aplicado_no_se_repite_si_MDM_ya_tiene_lo_que_quedo_fuera_o_lo_que_lo_impidio_sigue()
    {
        var first = Same();
        Earlier([first], first);
        var published = UnLocodeFile.Read(Csv).Lines[0].Port!;
        var same = new KnownPort(Guid.NewGuid(), 1, published, IsActive: true, IsManual: false);

        HasPort(same);
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile, "alguien ya lo dejó igual a mano");
        HasPort(same with { IsActive = false, IsParentActive = false });
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile, "su división sigue desactivada");
        _added.Should().BeNull();

        HasPort(same with { IsActive = false });
        (await UploadAsync(Metadata)).IsSuccess.Should().BeTrue("la división ya está activa");
    }

    [Fact]
    public async Task Un_archivo_ya_aplicado_se_admite_otra_vez_si_ahora_se_puede_cargar_lo_que_quedo_fuera()
    {
        var first = Same();
        Earlier([first], first);

        (await UploadAsync(Metadata)).IsSuccess.Should().BeTrue();
        (await UploadAsync(Metadata with { CountryCode = "PE" })).IsSuccess.Should().BeTrue();
        (await UploadAsync(Metadata with { CountryCode = "CL" })).Error.Should().Be(GeoImportErrors.DuplicateFile, "esa línea no es del país que se pide");
    }

    [Fact]
    public async Task Una_carga_acotada_a_otro_pais_no_cuenta_como_la_ultima_de_este()
    {
        var first = Same();
        Earlier([first, Same(day: 2, country: "CL")], first);

        (await UploadAsync(Metadata)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public async Task Un_archivo_cargado_solo_para_un_pais_se_admite_otra_vez_para_los_demas()
    {
        Earlier([Same(country: "CL")]);

        (await UploadAsync(Metadata)).IsSuccess.Should().BeTrue("nadie miró Perú");
        (await UploadAsync(Metadata with { CountryCode = "PE" })).IsSuccess.Should().BeTrue();
        (await UploadAsync(Metadata with { CountryCode = "CL" })).Error.Should().Be(GeoImportErrors.DuplicateFile);
        Earlier([Same(country: "CL"), Same(day: 2, country: "PE")]);
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile, "la segunda ya miró Perú");
    }

    [Fact]
    public async Task Lo_que_sigue_sin_poder_cargarse_no_permite_repetir_el_archivo()
    {
        var first = Same();
        Earlier([first], first);

        _imports.Setup(i => i.ListActiveCountriesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new HashSet<string> { "CL" });
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile, "MDM sigue sin tener el país");

        Earlier([first], first);
        (await UploadAsync(Metadata, Encoding.UTF8.GetBytes(",PE,CLL,Callao,Callao,CAL,ZZ,1--4----,0401,,,\n,PE,PAI,Paita,Paita,PIU,AI,1-------,0401,,,\n")))
            .Error.Should().Be(GeoImportErrors.DuplicateFile, "la línea sigue sin poder leerse");
        _added.Should().BeNull();
    }

    [Fact]
    public async Task Un_archivo_con_un_lote_sin_terminar_ya_recuperado_o_con_una_edicion_posterior_no_se_repite()
    {
        var first = Same();

        Earlier([first, Same(day: 2) with { IsFinished = false }], first);
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile, "el otro lote sigue en curso");
        Earlier([first, Same(day: 2)], first);
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile, "la segunda carga ya lo recuperó");
        Earlier([first, new EarlierImport(Guid.NewGuid(), IsSameFile: false, IsFinished: false) { IsApproved = true, DataCutoffDate = first.DataCutoffDate.AddMonths(6) }], first);
        (await UploadAsync(Metadata)).Error.Should().Be(GeoImportErrors.DuplicateFile, "hay una edición posterior");
        _added.Should().BeNull();

        Earlier([first, new EarlierImport(Guid.NewGuid(), IsSameFile: false, IsFinished: true) { IsApproved = true, DataCutoffDate = first.DataCutoffDate }], first);
        (await UploadAsync(Metadata)).IsSuccess.Should().BeTrue("otra parte de la misma edición no es posterior");

        Earlier([first, new EarlierImport(Guid.NewGuid(), IsSameFile: false, IsFinished: false) { DataCutoffDate = first.DataCutoffDate.AddMonths(6) }], first);
        (await UploadAsync(Metadata)).IsSuccess.Should().BeTrue("la edición posterior aún puede rechazarse");
    }

    [Fact]
    public async Task Decidir_anota_la_ultima_decision_de_cada_diferencia()
    {
        _batch = Batch(pending: 1);
        var diff = Guid.NewGuid();
        DiffDecisionBatch? decided = null;
        _imports.Setup(i => i.DecideAsync(It.IsAny<DiffDecisionBatch>(), It.IsAny<CancellationToken>()))
            .Callback((DiffDecisionBatch b, CancellationToken _) => decided = b).ReturnsAsync(1);

        var result = await new DecideImportDiffsCommandHandler(Reviewer, _imports.Object)
            .Handle(new DecideImportDiffsCommand(Id, 5, [new(diff, "Accept"), new(diff, "Exclude")]), Ct);

        result.Value.Version.Should().Be(6);
        decided!.Decisions.Should().Equal(new DiffDecisionInput(diff, DiffDecision.Exclude));
        _batch.State.PendingDecisions.Should().Be(0);
    }

    [Fact]
    public async Task Decidir_rechaza_una_lista_vacia_un_literal_desconocido_y_una_diferencia_de_otro_lote()
    {
        var handler = new DecideImportDiffsCommandHandler(Reviewer, _imports.Object);
        _imports.Setup(i => i.DecideAsync(It.IsAny<DiffDecisionBatch>(), It.IsAny<CancellationToken>())).ReturnsAsync((int?)null);

        (await handler.Handle(new DecideImportDiffsCommand(Id, 5, []), Ct)).Error.Should().Be(GeoImportValidation.DecisionsCountInvalid);
        (await handler.Handle(new DecideImportDiffsCommand(Id, 5, [new(Guid.NewGuid(), "Quizas")]), Ct)).Error.Should().Be(GeoImportValidation.DecisionInvalid);
        (await handler.Handle(new DecideImportDiffsCommand(Id, 5, [new(Guid.NewGuid(), "Accept")]), Ct)).Error.Should().Be(GeoImportErrors.DiffNotFound);
        _audit.Should().BeEmpty();
    }

    [Fact]
    public async Task Aprobar_comprueba_la_version_lo_desactualizado_y_deja_el_motivo()
    {
        var handler = new ApproveGeoImportCommandHandler(Reviewer, _imports.Object);

        (await handler.Handle(new ApproveGeoImportCommand(Guid.NewGuid(), 5, null), Ct)).Error.Should().Be(GeoImportErrors.NotFound);
        (await handler.Handle(new ApproveGeoImportCommand(Id, 4, null), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(new ApproveGeoImportCommand(Id, 5, new string('x', 501)), Ct)).Error.Should().Be(DomainErrors.Validation.ReasonTooLong);
        _imports.Setup(i => i.IsStaleAsync(Id, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await handler.Handle(new ApproveGeoImportCommand(Id, 5, null), Ct)).Error.Should().Be(GeoImportErrors.Stale);
        _imports.Setup(i => i.IsStaleAsync(Id, It.IsAny<CancellationToken>())).ReturnsAsync(false);

        (await handler.Handle(new ApproveGeoImportCommand(Id, 5, " Publicación revisada "), Ct)).Value.Status.Should().Be("Approved");

        _audit.Should().ContainSingle().Which.Should().Match<AuditEntry>(a => a.Action == AuditActions.GeoImportApproved && a.Reason == "Publicación revisada");
    }

    [Fact]
    public async Task Rechazar_exige_motivo()
    {
        var handler = new RejectGeoImportCommandHandler(Reviewer);

        (await handler.Handle(new RejectGeoImportCommand(Id, 5, " "), Ct)).Error.Should().Be(GeoImportValidation.ReasonRequired);
        (await handler.Handle(new RejectGeoImportCommand(Id, 5, "Edición equivocada"), Ct)).Value.Status.Should().Be("Rejected");
    }

    public static TheoryData<SearchTradeLocationsQuery, string> BusquedasNoAdmitidas() => new()
    {
        { new SearchTradeLocationsQuery { UneceStatus = "AI", Functions = ["SEAPORT"] }, PartyListErrors.FilterRequired },
        { new SearchTradeLocationsQuery { UnLocode = "PE" }, PartyListErrors.FilterRequired },
        { new SearchTradeLocationsQuery { UnLocode = "PE1" }, TradeLocationErrors.UnLocodeInvalid },
        { new SearchTradeLocationsQuery { Name = "x" }, PlaceQueryErrors.NameLength },
        { new SearchTradeLocationsQuery { CountryCode = "PE", Functions = ["MUELLE"] }, TradeLocationErrors.FunctionInvalid },
        { new SearchTradeLocationsQuery { CountryCode = "PE", UneceStatus = "ZZ" }, TradeLocationErrors.UneceStatusInvalid },
        { new SearchTradeLocationsQuery { CountryCode = "PE", Origin = "Otro" }, TradeLocationErrors.OriginInvalid },
        { new SearchTradeLocationsQuery { CountryCode = "PE", Limit = 0 }, PartyListErrors.LimitOutOfRange },
        { new SearchTradeLocationsQuery { CountryCode = "PE", Cursor = "roto" }, PartyListErrors.CursorInvalid },
    };

    [Theory]
    [MemberData(nameof(BusquedasNoAdmitidas))]
    public async Task Buscar_puertos_exige_un_filtro_que_acote(SearchTradeLocationsQuery query, string error) =>
        (await new SearchTradeLocationsQueryHandler(_ports.Object, new(TimeProvider.System)).Handle(query, Ct)).Error.Should().Be(error);

    [Fact]
    public async Task El_cursor_de_puertos_solo_vale_con_los_mismos_filtros()
    {
        var handler = new SearchTradeLocationsQueryHandler(_ports.Object, new(TimeProvider.System));
        _ports.Setup(p => p.SearchAsync(It.IsAny<TradeLocationFilter>(), It.IsAny<StoreSlice<PlacePosition>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PlaceRows([], new PlacePosition("PECLL", Id), null));
        var query = new SearchTradeLocationsQuery { CountryCode = "PE", Functions = ["SEAPORT"] };
        var next = (await handler.Handle(query, Ct)).Value.NextCursor;

        (await handler.Handle(query with { Cursor = next, Limit = 10 }, Ct)).IsSuccess.Should().BeTrue();
        (await handler.Handle(query with { Cursor = next, Functions = ["AIRPORT"] }, Ct)).Error.Should().Be(PartyListErrors.CursorInvalid);
    }

    [Fact]
    public async Task Las_listas_de_importaciones_rechazan_literales_desconocidos_y_un_lote_que_no_existe()
    {
        var lists = new ListGeoImportsQueryHandler(_store.Object);
        var diffs = new ListImportDiffsQueryHandler(_store.Object);

        (await lists.Handle(new ListGeoImportsQuery(null, null, null, null), Ct)).Error.Should().Be(PartyListErrors.FilterRequired);
        (await lists.Handle(new ListGeoImportsQuery("UNECE", "Perdido", null, null), Ct)).Error.Should().Be(ApplicationErrors.Validation.StatusInvalid);
        (await diffs.Handle(new ListImportDiffsQuery(Id) { Kind = "Movido" }, Ct)).Error.Should().Be(GeoImportValidation.KindInvalid);
        (await diffs.Handle(new ListImportDiffsQuery(Id) { ApplyStatus = "Quizas" }, Ct)).Error.Should().Be(GeoImportValidation.ApplyStatusInvalid);
        (await diffs.Handle(new ListImportDiffsQuery(Id), Ct)).Error.Should().Be(GeoImportErrors.NotFound);
    }
}
