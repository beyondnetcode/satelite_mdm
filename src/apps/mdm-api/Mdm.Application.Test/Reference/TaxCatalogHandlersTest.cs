namespace Mdm.Application.Test.Reference;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Reference;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Test.Support;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.TaxCatalogs;

/// <summary>Escrituras de los tipos de afectación y de los códigos de detracción, con puertos simulados.</summary>
public sealed class TaxCatalogHandlersTest : HandlerFixture
{
    private static readonly DateOnly Start = new(2026, 1, 1);
    private static readonly TaxCatalogKey Key = new(TaxCatalogKind.DetractionCode, "PE", "PE-019");

    private readonly Mock<ITaxCatalogRepository> _catalogs = new();
    private readonly Mock<IAsyncDisposable> _turn = new();
    private readonly TaxCatalogWriter _writer;
    private bool _isLocked;

    public TaxCatalogHandlersTest()
    {
        _writer = new TaxCatalogWriter(_catalogs.Object, UnitOfWork.Object, Audit, new BusinessClock(TimeProvider.System));
        _catalogs.Setup(c => c.LockAsync(It.IsAny<CancellationToken>())).Callback(() => _isLocked = true).ReturnsAsync(_turn.Object);
        _turn.Setup(t => t.DisposeAsync()).Callback(() => _isLocked = false);
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => _isLocked.Should().BeTrue()).Returns(Task.CompletedTask);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static DetractionRateInput Rate(decimal? percent = 10, DateOnly? to = null) => new(percent, Start, to);

    private static RegisterTaxCatalogEntryCommand New() =>
        new(TaxCatalogKind.DetractionCode, "PE", " pe-019 ") { OfficialCode = "019", Name = " Arrendamiento ", Rates = [Rate()] };

    private Task<Result<TaxCatalogWritten>> RegisterAsync(RegisterTaxCatalogEntryCommand command) => new RegisterTaxCatalogEntryCommandHandler(_writer).Handle(command, Ct);

    private Task<Result<TaxCatalogWritten>> ChangeAsync(long version = 1, string? bodyCode = null, params DetractionRateInput[] rates) =>
        new ChangeTaxCatalogEntryCommandHandler(_writer).Handle(new ChangeTaxCatalogEntryCommand(Key, version, "Otro nombre") { BodyCode = bodyCode, Rates = rates }, Ct);

    private Task<Result<TaxCatalogWritten>> SwitchAsync(bool active, long version) =>
        new SetTaxCatalogEntryActiveCommandHandler(_writer).Handle(new SetTaxCatalogEntryActiveCommand(Key, version, active), Ct);

    private TaxCatalogEntry Stored()
    {
        var requested = new NewTaxCatalogEntry(Key.Kind, Key.CountryCode, TaxCatalogCode.Create(Key.Code))
        {
            OfficialCode = OfficialTaxCode.Create("019"),
            Name = Name.Create("Arrendamiento"),
            Status = TaxCatalogStatus.Inactive,
        };
        var entry = TaxCatalogEntry.Register(requested, new TaxCatalogOperation(ActorId.Create("carga-inicial"), DateTimeOffset.UtcNow)).Value;
        // Lo que se decide con el código se lee ya con el turno tomado.
        _catalogs.Setup(c => c.GetAsync(Key, It.IsAny<CancellationToken>())).Callback(() => _isLocked.Should().BeTrue()).ReturnsAsync(entry);
        return entry;
    }

    [Fact]
    public async Task El_alta_nace_desactivada_con_sus_tramos_y_deja_su_asiento()
    {
        TaxCatalogEntry? added = null;
        _catalogs.Setup(c => c.AddAsync(It.IsAny<TaxCatalogEntry>(), It.IsAny<CancellationToken>())).Callback<TaxCatalogEntry, CancellationToken>((e, _) => added = e);

        (await RegisterAsync(New())).Value.Should().Be(new TaxCatalogWritten("PE", "PE-019", 1));

        (added!.Status, added.Name.GetValue(), added.Rates.Count).Should().Be((TaxCatalogStatus.Inactive, "Arrendamiento", 1));
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry("detraction_code.registered", added.EntryId, null, ActorName, null)
        {
            Change = new AuditedChange(
                "PE-019",
                null,
                """{"officialCode":"019","name":"Arrendamiento","isActive":false,"version":1,"rates":[{"ratePercent":10,"validFrom":"2026-01-01"}]}"""),
        });
        _isLocked.Should().BeFalse();
    }

    [Fact]
    public async Task Ni_el_codigo_ni_el_oficial_se_repiten()
    {
        _catalogs.Setup(c => c.OfficialCodeExistsAsync(It.IsAny<TaxCatalogEntry>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await RegisterAsync(New())).Error.Should().Be("detraction_code.official_code_not_unique");

        Stored();
        (await RegisterAsync(New())).Error.Should().Be("detraction_code.code_not_unique");
        Appended.Should().BeEmpty();
    }

    [Theory]
    [InlineData(DuplicateKeyConflictException.DetractionCode, "detraction_code.code_not_unique")]
    [InlineData(DuplicateKeyConflictException.DetractionOfficialCode, "detraction_code.official_code_not_unique")]
    [InlineData(DuplicateKeyConflictException.TaxAffectationTypeCode, "tax_affectation_type.code_not_unique")]
    [InlineData(DuplicateKeyConflictException.TaxAffectationTypeOfficialCode, "tax_affectation_type.official_code_not_unique")]
    [InlineData(DuplicateKeyConflictException.DetractionRate, ApplicationErrors.VersionMismatch)]
    public async Task Lo_que_solo_ve_el_motor_tambien_se_traduce(string constraint, string error)
    {
        SaveThrows(new DuplicateKeyConflictException(constraint));

        (await RegisterAsync(New())).Error.Should().Be(error);
    }

    [Fact]
    public async Task Un_cambio_dice_primero_la_forma_despues_que_no_existe_la_version_y_la_regla()
    {
        (await ChangeAsync(9, "PE-020", Rate(null))).Error.Should().Be(TaxCatalogErrors.Validation.Required);
        (await ChangeAsync(9, "PE-020", Rate(200))).Error.Should().Be(TaxCatalogErrors.NotFound);

        var entry = Stored();
        (await ChangeAsync(9, "PE-020", Rate(200))).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await ChangeAsync(1, "PE-020", Rate(200))).Error.Should().Be("detraction_code.code_immutable");
        (await ChangeAsync(1, null, Rate(200), Rate())).Error.Should().Be(TaxCatalogErrors.RateInvalid);
        (await ChangeAsync(1, null, Rate(), Rate())).Error.Should().Be(TaxCatalogErrors.RatesOverlap);
        Appended.Should().BeEmpty();
        _isLocked.Should().BeFalse();

        (await ChangeAsync(1, "pe-019", Rate(4))).Value.Version.Should().Be(2);
        (entry.Name.GetValue(), entry.Rates.Single().RatePercent).Should().Be(("Otro nombre", 4m));
        Appended.Should().ContainSingle().Which.Action.Should().Be("detraction_code.changed");
    }

    [Fact]
    public async Task La_forma_de_los_tramos_dice_cual_esta_mal()
    {
        async Task<(string, object)> FailAsync(IReadOnlyList<DetractionRateInput?>? rates)
        {
            var failed = await new ChangeTaxCatalogEntryCommandHandler(_writer).Handle(new ChangeTaxCatalogEntryCommand(Key, 1, "X") { Rates = rates }, Ct);
            return (failed.Error, failed.Details.Should().ContainSingle(d => d.Key == ApplicationErrors.FieldDetail).Which.Value);
        }

        (await FailAsync(null)).Should().Be(("validation.required", "rates"));
        (await FailAsync([.. Enumerable.Repeat(Rate(), 51)])).Should().Be(("validation.out_of_range", "rates"));
        (await FailAsync([Rate(), null])).Should().Be(("validation.required", "rates[1].ratePercent"));
        (await FailAsync([new DetractionRateInput(10, null, null)])).Should().Be(("validation.required", "rates[0].validFrom"));
        (await FailAsync([Rate(to: Start.AddDays(-1))])).Should().Be((DomainErrors.Validation.ValidToBeforeValidFrom, "rates[0].validTo"));
        (await RegisterAsync(New() with { Rates = [Rate(null)] })).Error.Should().Be("validation.required");
        (await RegisterAsync(New() with { Rates = null })).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public async Task Un_tipo_de_afectacion_no_pide_tramos()
    {
        var command = new ChangeTaxCatalogEntryCommand(Key with { Kind = TaxCatalogKind.TaxAffectationType }, 1, "X");

        (await new ChangeTaxCatalogEntryCommandHandler(_writer).Handle(command, Ct)).Error.Should().Be(TaxCatalogErrors.NotFound);
    }

    [Fact]
    public async Task Activar_y_desactivar_dejan_su_asiento()
    {
        Stored();

        (await SwitchAsync(active: true, version: 1)).Value.Version.Should().Be(2);
        (await SwitchAsync(active: false, version: 2)).Value.Version.Should().Be(3);

        Appended.Select(a => a.Action).Should().Equal("detraction_code.activated", "detraction_code.deactivated");
    }

    /// <summary>G-805 y G-806: un tramo vencido se corrige, y el asiento guarda todos los de antes y todos los de después.</summary>
    [Fact]
    public async Task Corregir_un_tramo_vencido_deja_los_valores_de_antes_y_de_despues()
    {
        Stored();
        var ended = Start.AddDays(30);
        await ChangeAsync(1, null, Rate(10, ended), new DetractionRateInput(4, ended.AddDays(1), null));
        await ChangeAsync(2, null, Rate(9.5m, ended), new DetractionRateInput(4, ended.AddDays(1), null));

        const string Current = """{"ratePercent":4,"validFrom":"2026-02-01"}""";
        var change = Appended[^1].Change!;
        change.SubjectCode.Should().Be("PE-019");
        change.Before.Should().Be($$"""{"officialCode":"019","name":"Otro nombre","isActive":false,"version":2,"rates":[{"ratePercent":10,"validFrom":"2026-01-01","validTo":"2026-01-31"},{{Current}}]}""");
        change.After.Should().Be($$"""{"officialCode":"019","name":"Otro nombre","isActive":false,"version":3,"rates":[{"ratePercent":9.5,"validFrom":"2026-01-01","validTo":"2026-01-31"},{{Current}}]}""");
    }

    [Fact]
    public async Task Contrastar_deja_su_asiento_y_no_se_repite()
    {
        var entry = Stored();
        Task<Result<TaxCatalogWritten>> VerifyAsync(long version) =>
            new VerifyTaxCatalogEntryCommandHandler(_writer).Handle(new VerifyTaxCatalogEntryCommand(Key, version), Ct);

        (await VerifyAsync(9)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await VerifyAsync(1)).Value.Version.Should().Be(2);
        (await VerifyAsync(2)).Error.Should().Be("detraction_code.already_verified");

        entry.Verification!.By.Should().Be(ActorName);
        var saved = Appended.Should().ContainSingle().Which;
        saved.Action.Should().Be("detraction_code.verified");
        saved.ActorId.Should().Be(ActorName);
        saved.Change!.Before.Should().NotContain("verifiedAt");
        saved.Change.After.Should().Contain("\"verifiedAt\":").And.NotContain("verifiedBy").And.NotContain(ActorName, "quién lo hizo solo consta en el asiento");
    }

    [Fact]
    public async Task Sin_usuario_no_se_guarda()
    {
        CurrentUser.SetupGet(u => u.ActorId).Returns((string?)null);

        (await RegisterAsync(New())).Error.Should().Be(ApplicationErrors.UserRequired);
        (await SwitchAsync(active: true, version: 1)).Error.Should().Be(ApplicationErrors.UserRequired);
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public void La_peticion_dice_los_campos_que_estan_mal()
    {
        static IEnumerable<string> Errors(FluentValidation.Results.ValidationResult result) => result.Errors.Select(e => e.ErrorMessage);
        var register = new RegisterTaxCatalogEntryCommandValidator();

        Errors(register.Validate(new RegisterTaxCatalogEntryCommand(TaxCatalogKind.DetractionCode, "pe", " "))).Should().Equal(
            "validation.code_required", "validation.country_code_invalid", TaxCatalogErrors.Validation.OfficialCodeRequired, DomainErrors.Validation.NameRequired);
        Errors(register.Validate(New() with { Code = " PE-" + new string('1', 47) + " " })).Should().BeEmpty();
        Errors(register.Validate(New() with { Code = "PE-" + new string('1', 48) })).Should().Equal(DomainErrors.Validation.CodeTooLong);
        Errors(register.Validate(New() with { OfficialCode = "12345678901" })).Should().Equal(TaxCatalogErrors.Validation.OfficialCodeTooLong);
        Errors(new ChangeTaxCatalogEntryCommandValidator().Validate(new ChangeTaxCatalogEntryCommand(Key, 0, " ")))
            .Should().Equal(ApplicationErrors.Validation.ExpectedVersionInvalid, DomainErrors.Validation.NameRequired);
        Errors(new VerifyTaxCatalogEntryCommandValidator().Validate(new VerifyTaxCatalogEntryCommand(Key, 0)))
            .Should().Equal(ApplicationErrors.Validation.ExpectedVersionInvalid);
        Errors(new SetTaxCatalogEntryActiveCommandValidator().Validate(new SetTaxCatalogEntryActiveCommand(Key, 0, true)))
            .Should().Equal(ApplicationErrors.Validation.ExpectedVersionInvalid);
    }
}
