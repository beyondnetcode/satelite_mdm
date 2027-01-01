using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Regional;
using Mdm.Domain.Units;

namespace Mdm.Domain.Test.Units;

/// <summary>Reglas de las unidades de medida y de su equivalencia (SC-11 a SC-15 de API-MDM-004, D-109).</summary>
public sealed class UnitOfMeasureTest
{
    private static readonly ActorId Ana = ActorId.Create("ana");
    private static readonly UnitOfMeasureData Ounce = new("Onza")
    {
        UnEce20Code = "ONZ",
        TaxCodes = [new UnitTaxCode("PE", "ONZ")],
        Dimension = UnitDimension.Mass,
        MeasurementSystem = MeasurementSystem.Imperial,
        Conversion = new UnitConversion("KGM", 0.028349523125m),
    };

    private static Result<UnitOfMeasure> Register(UnitOfMeasureData data, string? code = "OUNCE") =>
        UnitOfMeasure.Register(new NewUnitOfMeasure(UnitCode.Create(code), data, UnitStatus.Inactive), Ana);

    [Fact]
    public void Nace_en_el_estado_pedido_con_el_codigo_normalizado()
    {
        var unit = UnitOfMeasure.Register(new NewUnitOfMeasure(UnitCode.Create(" pie-cubico  seco "), Ounce, UnitStatus.Active), Ana).Value;

        unit.Code.GetValue().Should().Be("PIE_CUBICO_SECO");
        (unit.Version, unit.Status).Should().Be((1, UnitStatus.Active));
        Register(Ounce).Value.Status.Should().Be(UnitStatus.Inactive);
    }

    [Theory]
    [InlineData("A")]
    [InlineData("1A")]
    [InlineData("TONELADA_MÉTRICA")]
    public void El_codigo_empieza_por_letra_y_no_lleva_tildes(string code) =>
        Register(Ounce, code).Error.Should().Be(UnitOfMeasureErrors.CodeInvalid);

    public static TheoryData<UnitOfMeasureData, string> Invalid => new()
    {
        { Ounce with { Name = " " }, DomainErrors.Validation.NameRequired },
        { Ounce with { Name = new string('x', 201) }, DomainErrors.Validation.NameTooLong },
        { Ounce with { UnEce20Code = "K-G" }, UnitOfMeasureErrors.Validation.UnEce20CodeInvalid },
        { Ounce with { UnEce20Code = "KGMX" }, UnitOfMeasureErrors.Validation.UnEce20CodeInvalid },
        { Ounce with { TaxCodes = [new UnitTaxCode("ZZ", "A")] }, UnitOfMeasureErrors.Validation.TaxCodesInvalid },
        { Ounce with { TaxCodes = [new UnitTaxCode("PE", "")] }, UnitOfMeasureErrors.Validation.TaxCodesInvalid },
        { Ounce with { TaxCodes = [new UnitTaxCode("PE", "A"), new UnitTaxCode("PE", "B")] }, UnitOfMeasureErrors.Validation.TaxCodesDuplicate },
        { Ounce with { Conversion = new UnitConversion("KGM", null) }, UnitOfMeasureErrors.Validation.FactorInvalid },
        { Ounce with { Conversion = new UnitConversion("KGM", 0m) }, UnitOfMeasureErrors.Validation.FactorInvalid },
        { Ounce with { Conversion = new UnitConversion("LBR", 0.0625m) }, UnitOfMeasureErrors.ReferenceMismatch },
        { Ounce with { Dimension = UnitDimension.Volume }, UnitOfMeasureErrors.ReferenceMismatch },
        { Ounce with { Dimension = UnitDimension.Count }, UnitOfMeasureErrors.NotConvertible },
        { Ounce with { Dimension = null }, UnitOfMeasureErrors.NotConvertible },
    };

    [Theory]
    [MemberData(nameof(Invalid), DisableDiscoveryEnumeration = true)]
    public void Cada_dato_tiene_su_codigo_al_registrar_y_al_cambiar(UnitOfMeasureData data, string error)
    {
        var unit = Register(Ounce).Value;

        Register(data).Error.Should().Be(error);
        unit.Change(data, UnitStatus.Active, Ana).Error.Should().Be(error);
        (unit.Version, unit.Status).Should().Be((1, UnitStatus.Inactive));
    }

    [Fact]
    public void Toda_magnitud_menos_el_conteo_tiene_su_unidad_de_referencia()
    {
        DomainEnumerations().ToDictionary(d => d.Name, UnitConversion.ReferenceOf).Should().Equal(new Dictionary<string, string?>
        {
            ["mass"] = "KGM",
            ["volume"] = "MTQ",
            ["length"] = "MTR",
            ["time"] = "SEC",
            ["count"] = null,
        });

        static IEnumerable<UnitDimension> DomainEnumerations() => [UnitDimension.Mass, UnitDimension.Volume, UnitDimension.Length, UnitDimension.Time, UnitDimension.Count];
    }

    [Theory]
    [InlineData("0.45359237", "0.45359237")]
    [InlineData("1234567890123.123456789012345", "1234567890123.123456789012345")]
    [InlineData("12345678901234", null)]
    [InlineData("0.1234567890123456", null)]
    [InlineData("1,5", null)]
    [InlineData("1e3", null)]
    [InlineData("-1", null)]
    [InlineData(" 1", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void El_factor_se_lee_entero_o_no_se_lee(string? text, string? expected) =>
        UnitConversion.ParseFactor(text).Should().Be(expected is null ? null : decimal.Parse(expected, System.Globalization.CultureInfo.InvariantCulture));

    [Fact]
    public void Un_cambio_puede_cambiar_tambien_el_estado_en_la_misma_version()
    {
        var unit = Register(Ounce).Value;

        unit.Change(Ounce with { Conversion = null }, UnitStatus.Active, Ana).IsSuccess.Should().BeTrue();
        (unit.Version, unit.Status, unit.Data.Conversion).Should().Be((2, UnitStatus.Active, null));
        unit.Change(Ounce, null, Ana).IsSuccess.Should().BeTrue();
        (unit.Version, unit.Status, unit.Data.Conversion).Should().Be((3, UnitStatus.Active, Ounce.Conversion));
        unit.PersistedVersion.Should().Be(1);
    }

    [Fact]
    public void Se_activa_y_se_desactiva_y_repetirlo_se_dice()
    {
        var unit = Register(Ounce).Value;

        unit.Deactivate(Ana).Error.Should().Be(UnitOfMeasureErrors.AlreadyInactive);
        unit.Activate(Ana).IsSuccess.Should().BeTrue();
        unit.Activate(Ana).Error.Should().Be(UnitOfMeasureErrors.AlreadyActive);
        unit.Deactivate(Ana).IsSuccess.Should().BeTrue();
        unit.Version.Should().Be(3);
    }

    [Fact]
    public void Sin_actor_no_se_escribe() =>
        Register(Ounce).Value.Change(Ounce, null, ActorId.Create(null)).Error.Should().Be(DomainErrors.Validation.ActorRequired);
}
