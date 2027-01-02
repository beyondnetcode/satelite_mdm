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
using Mdm.Domain.Units;

/// <summary>Escrituras de las unidades de medida, con puertos simulados.</summary>
public sealed class UnitOfMeasureHandlersTest : HandlerFixture
{
    private static readonly UnitOfMeasureInput Ounce = new("Onza")
    {
        UnEce20Code = " onz ",
        TaxCodes = [new UnitTaxCodeInput("pe", " onz ")],
        Dimension = "mass",
        MeasurementSystem = "imperial",
        Conversion = new UnitConversionInput("kgm", "0.028349523125"),
    };

    private readonly Mock<IUnitOfMeasureRepository> _units = new();
    private readonly Mock<IAsyncDisposable> _turn = new();
    private readonly List<string> _steps = [];
    private readonly UnitOfMeasureWriter _writer;

    public UnitOfMeasureHandlersTest()
    {
        _writer = new UnitOfMeasureWriter(_units.Object, UnitOfWork.Object, Audit);
        _units.Setup(c => c.LockAsync(It.IsAny<CancellationToken>())).Callback(() => _steps.Add("retener")).ReturnsAsync(_turn.Object);
        _turn.Setup(t => t.DisposeAsync()).Callback(() => _steps.Add("soltar"));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<UnitOfMeasureWritten>> RegisterAsync(UnitOfMeasureInput? data = null) =>
        new RegisterUnitOfMeasureCommandHandler(_writer).Handle(new RegisterUnitOfMeasureCommand("ounce", data ?? Ounce), Ct);

    private Task<Result<UnitOfMeasureWritten>> ChangeAsync(long version = 1, string? bodyCode = null) =>
        new ChangeUnitOfMeasureCommandHandler(_writer).Handle(
            new ChangeUnitOfMeasureCommand("OUNCE", version, Ounce with { Conversion = null }) { BodyCode = bodyCode, Active = true }, Ct);

    private Task<Result<UnitOfMeasureWritten>> SwitchAsync(bool active, long version = 1) =>
        new SetUnitOfMeasureActiveCommandHandler(_writer).Handle(new SetUnitOfMeasureActiveCommand("OUNCE", version, active), Ct);

    private UnitOfMeasure Stored()
    {
        var unit = UnitOfMeasure.Register(new NewUnitOfMeasure(UnitCode.Create("OUNCE"), Ounce.ToData(), UnitStatus.Inactive), ActorId.Create("carga-inicial")).Value;
        _units.Setup(u => u.GetAsync("OUNCE", It.IsAny<CancellationToken>())).ReturnsAsync(unit);
        return unit;
    }

    private void VerifyNotSaved()
    {
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Appended.Should().BeEmpty();
    }

    /// <summary>Un servicio que se está guardando no se queda con uno que se desactiva a la vez (D-130).</summary>
    [Fact]
    public async Task Un_cambio_retiene_el_catalogo_desde_antes_de_leerlo_hasta_guardarlo()
    {
        var stored = Stored();
        _units.Setup(c => c.GetAsync(stored.Code.GetValue(), It.IsAny<CancellationToken>())).Callback(() => _steps.Add("leer")).ReturnsAsync(stored);
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => _steps.Add("guardar")).Returns(Task.CompletedTask);

        (await SwitchAsync(active: true)).IsSuccess.Should().BeTrue();
        (await SwitchAsync(active: false, version: 99)).IsFailure.Should().BeTrue();

        _steps.Should().Equal("retener", "leer", "guardar", "soltar", "retener", "leer", "soltar");
    }

    [Fact]
    public async Task El_alta_guarda_los_datos_normalizados_con_su_asiento()
    {
        UnitOfMeasure? added = null;
        _units.Setup(u => u.AddAsync(It.IsAny<UnitOfMeasure>(), It.IsAny<CancellationToken>())).Callback<UnitOfMeasure, CancellationToken>((u, _) => added = u);

        (await RegisterAsync()).Value.Should().Be(new UnitOfMeasureWritten("OUNCE", 1));

        added!.Status.Should().Be(UnitStatus.Inactive);
        added.Data.Should().BeEquivalentTo(new
        {
            UnEce20Code = "ONZ",
            TaxCodes = new[] { new UnitTaxCode("PE", "ONZ") },
            Dimension = UnitDimension.Mass,
            MeasurementSystem = MeasurementSystem.Imperial,
            Conversion = new UnitConversion("KGM", 0.028349523125m),
        });
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.UnitOfMeasureRegistered, added.UnitId, null, ActorName, null));
    }

    [Fact]
    public async Task El_codigo_no_se_repite_ni_en_una_carrera()
    {
        SaveThrows(new DuplicateKeyConflictException(DuplicateKeyConflictException.UnitOfMeasureCode));
        (await RegisterAsync()).Error.Should().Be(UnitOfMeasureErrors.CodeNotUnique);

        Stored();
        (await RegisterAsync()).Error.Should().Be(UnitOfMeasureErrors.CodeNotUnique);
    }

    [Fact]
    public async Task Un_cambio_reemplaza_los_datos_y_deja_su_asiento()
    {
        var unit = Stored();

        (await ChangeAsync(bodyCode: "ounce")).Value.Should().Be(new UnitOfMeasureWritten("OUNCE", 2));

        (unit.Data.Conversion, unit.Status).Should().Be((null, UnitStatus.Active));
        _units.Verify(u => u.UpdateAsync(unit, It.IsAny<CancellationToken>()), Times.Once);
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.UnitOfMeasureChanged, unit.UnitId, null, ActorName, null));
    }

    [Fact]
    public async Task Un_cambio_dice_primero_que_no_existe_despues_la_version_y_despues_la_regla()
    {
        (await ChangeAsync(version: 9, bodyCode: "OTRA")).Error.Should().Be(UnitOfMeasureErrors.NotFound);

        Stored();
        (await ChangeAsync(version: 9, bodyCode: "OTRA")).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await ChangeAsync(bodyCode: "OTRA")).Error.Should().Be(UnitOfMeasureErrors.CodeImmutable);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Activar_y_desactivar_dejan_su_asiento()
    {
        Stored();

        (await SwitchAsync(active: true)).Value.Version.Should().Be(2);
        (await SwitchAsync(active: false, version: 2)).Value.Version.Should().Be(3);

        Appended.Select(a => a.Action).Should().Equal(AuditActions.UnitOfMeasureActivated, AuditActions.UnitOfMeasureDeactivated);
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
    public void La_peticion_dice_los_campos_que_estan_mal()
    {
        var wrong = Ounce with { Dimension = "Mass", MeasurementSystem = "us", Conversion = new UnitConversionInput("KGM", "1,5") };
        var register = new RegisterUnitOfMeasureCommandValidator().Validate(new RegisterUnitOfMeasureCommand(" ", wrong));
        var change = new ChangeUnitOfMeasureCommandValidator().Validate(new ChangeUnitOfMeasureCommand("OUNCE", 0, Ounce with { TaxCodes = [null] }));
        var active = new SetUnitOfMeasureActiveCommandValidator().Validate(new SetUnitOfMeasureActiveCommand("OUNCE", 0, true));

        register.Errors.Select(e => e.ErrorMessage).Should().Equal(
            "validation.code_required", UnitOfMeasureErrors.Validation.DimensionInvalid, "validation.measurement_system_invalid", UnitOfMeasureErrors.Validation.FactorInvalid);
        change.Errors.Select(e => e.ErrorMessage).Should().Equal(ApplicationErrors.Validation.ExpectedVersionInvalid, UnitOfMeasureErrors.Validation.TaxCodesInvalid);
        active.Errors.Should().ContainSingle().Which.ErrorMessage.Should().Be(ApplicationErrors.Validation.ExpectedVersionInvalid);
    }
}
