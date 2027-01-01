namespace Mdm.Application.Test.Reference;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Reference;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Test.Support;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Regional;

/// <summary>Escrituras del catálogo de monedas, con puertos simulados.</summary>
public sealed class CurrencyHandlersTest : HandlerFixture
{
    private static readonly CurrencyData Peso = new("484", "Peso mexicano", 2);

    private readonly Mock<ICurrencyRepository> _currencies = new();
    private readonly CurrencyWriter _writer;

    public CurrencyHandlersTest() => _writer = new CurrencyWriter(_currencies.Object, UnitOfWork.Object, Audit);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<CurrencyWritten>> RegisterAsync(CurrencyData? data = null) =>
        new RegisterCurrencyCommandHandler(_writer).Handle(new RegisterCurrencyCommand("MXN", data ?? Peso), Ct);

    private Task<Result<CurrencyWritten>> ChangeAsync(long version = 1, CurrencyData? data = null) =>
        new ChangeCurrencyCommandHandler(_writer).Handle(new ChangeCurrencyCommand("MXN", version, data ?? Peso with { Name = "Peso" }), Ct);

    private Task<Result<CurrencyWritten>> SwitchAsync(bool active, long version = 1) =>
        new SetCurrencyActiveCommandHandler(_writer, _currencies.Object).Handle(new SetCurrencyActiveCommand("MXN", version, active) { Reason = "motivo" }, Ct);

    private Currency Stored()
    {
        var currency = Currency.Register(CurrencyCode.Create("MXN"), Peso, ActorId.Create("carga-inicial")).Value;
        _currencies.Setup(c => c.GetAsync("MXN", It.IsAny<CancellationToken>())).ReturnsAsync(currency);
        return currency;
    }

    private void NumericCodeIsTaken() =>
        _currencies.Setup(c => c.IsNumericCodeTakenAsync("484", "MXN", It.IsAny<CancellationToken>())).ReturnsAsync(true);

    private void VerifyNotSaved()
    {
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Appended.Should().BeEmpty();
    }

    [Fact]
    public async Task El_alta_la_guarda_con_su_asiento()
    {
        Currency? added = null;
        _currencies.Setup(c => c.AddAsync(It.IsAny<Currency>(), It.IsAny<CancellationToken>())).Callback<Currency, CancellationToken>((c, _) => added = c);

        (await RegisterAsync()).Value.Should().Be(new CurrencyWritten("MXN", 1));

        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.CurrencyRegistered, added!.CurrencyId, null, ActorName, null));
    }

    [Fact]
    public async Task El_alta_no_repite_ni_el_codigo_ni_el_numero()
    {
        NumericCodeIsTaken();
        (await RegisterAsync()).Error.Should().Be(CurrencyErrors.NumericCodeNotUnique);

        Stored();
        (await RegisterAsync()).Error.Should().Be(CurrencyErrors.CodeNotUnique);
        VerifyNotSaved();
    }

    [Theory]
    [InlineData(DuplicateKeyConflictException.CurrencyCode, CurrencyErrors.CodeNotUnique)]
    [InlineData(DuplicateKeyConflictException.CurrencyNumericCode, CurrencyErrors.NumericCodeNotUnique)]
    public async Task Una_carrera_en_el_alta_dice_lo_mismo(string constraint, string error)
    {
        SaveThrows(new DuplicateKeyConflictException(constraint));

        (await RegisterAsync()).Error.Should().Be(error);
    }

    [Fact]
    public async Task Un_cambio_sube_la_version_y_deja_su_asiento()
    {
        var currency = Stored();

        (await ChangeAsync()).Value.Should().Be(new CurrencyWritten("MXN", 2));

        _currencies.Verify(c => c.UpdateAsync(currency, It.IsAny<CancellationToken>()), Times.Once);
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.CurrencyChanged, currency.CurrencyId, null, ActorName, null));
    }

    [Fact]
    public async Task Un_cambio_dice_primero_que_no_existe_despues_la_version_y_despues_la_regla()
    {
        (await ChangeAsync(version: 9)).Error.Should().Be(CurrencyErrors.NotFound);

        Stored();
        NumericCodeIsTaken();
        (await ChangeAsync(version: 9)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await ChangeAsync()).Error.Should().Be(CurrencyErrors.NumericCodeNotUnique);

        _currencies.Verify(c => c.UpdateAsync(It.IsAny<Currency>(), It.IsAny<CancellationToken>()), Times.Never);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Desactivar_y_reactivar_dejan_su_asiento_con_el_motivo()
    {
        var currency = Stored();

        (await SwitchAsync(active: false)).Value.Version.Should().Be(2);
        (await SwitchAsync(active: true, version: 2)).Value.Version.Should().Be(3);

        Appended.Should().Equal(
            new AuditEntry(AuditActions.CurrencyDeactivated, currency.CurrencyId, null, ActorName, "motivo"),
            new AuditEntry(AuditActions.CurrencyActivated, currency.CurrencyId, null, ActorName, "motivo"));
    }

    [Fact]
    public async Task La_que_usa_un_pais_no_se_desactiva()
    {
        Stored();
        _currencies.Setup(c => c.IsInUseAsync("MXN", It.IsAny<CancellationToken>())).ReturnsAsync(true);

        (await SwitchAsync(active: false)).Error.Should().Be(CurrencyErrors.InUse);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Sin_usuario_no_se_guarda()
    {
        CurrentUser.SetupGet(u => u.ActorId).Returns((string?)null);

        (await RegisterAsync()).Error.Should().Be(ApplicationErrors.UserRequired);
        (await ChangeAsync()).Error.Should().Be(ApplicationErrors.UserRequired);
        VerifyNotSaved();
    }

    [Fact]
    public void La_peticion_dice_todos_los_campos_que_estan_mal()
    {
        var register = new RegisterCurrencyCommandValidator().Validate(new RegisterCurrencyCommand("mxn", new CurrencyData(null, null, null)));
        var change = new ChangeCurrencyCommandValidator().Validate(new ChangeCurrencyCommand("MXN", 0, Peso));
        var active = new SetCurrencyActiveCommandValidator().Validate(new SetCurrencyActiveCommand("MXN", 1, true) { Reason = new string('x', 501) });

        register.Errors.Select(e => e.ErrorMessage).Should().Equal(
            CurrencyErrors.Validation.CodeInvalid, CurrencyErrors.Validation.NumericCodeInvalid, "validation.name_required", CurrencyErrors.Validation.MinorUnitsInvalid);
        change.Errors.Should().ContainSingle().Which.ErrorMessage.Should().Be(ApplicationErrors.Validation.ExpectedVersionInvalid);
        active.Errors.Should().ContainSingle().Which.ErrorMessage.Should().Be("validation.reason_too_long");
    }
}
