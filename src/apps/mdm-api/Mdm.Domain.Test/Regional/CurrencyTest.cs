using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Regional;

namespace Mdm.Domain.Test.Regional;

/// <summary>Reglas del catálogo de monedas (RS-05 a RS-08 de API-MDM-006, D-108).</summary>
public sealed class CurrencyTest
{
    private static readonly ActorId Ana = ActorId.Create("ana");
    private static readonly CurrencyData Peso = new("484", "Peso mexicano", 2);

    private static Currency Registered() => Currency.Register(CurrencyCode.Create("MXN"), Peso, Ana).Value;

    [Fact]
    public void Nace_activa_en_la_version_1()
    {
        var currency = Currency.Register(CurrencyCode.Create("MXN"), Peso with { Name = " Peso mexicano " }, Ana).Value;

        currency.Code.GetValue().Should().Be("MXN");
        currency.Name.GetValue().Should().Be("Peso mexicano");
        currency.Version.Should().Be(1);
        currency.Status.Should().Be(CurrencyStatus.Active);
        currency.Audit.GetValue().CreatedBy.Should().Be("ana");
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("mxn")]
    [InlineData("MX")]
    [InlineData("MXNN")]
    [InlineData("MX1")]
    [InlineData("MXÑ")]
    [InlineData("MXN\n")]
    public void El_codigo_son_tres_letras_mayusculas(string? code) =>
        Currency.Register(CurrencyCode.Create(code), Peso, Ana).Error.Should().Be(CurrencyErrors.Validation.CodeInvalid);

    public static TheoryData<CurrencyData, string> Invalid => new()
    {
        { new CurrencyData(null, "Peso", 2), CurrencyErrors.Validation.NumericCodeInvalid },
        { new CurrencyData("48", "Peso", 2), CurrencyErrors.Validation.NumericCodeInvalid },
        { new CurrencyData("48A", "Peso", 2), CurrencyErrors.Validation.NumericCodeInvalid },
        { new CurrencyData("٤٨٤", "Peso", 2), CurrencyErrors.Validation.NumericCodeInvalid },
        { new CurrencyData("484", " ", 2), DomainErrors.Validation.NameRequired },
        { new CurrencyData("484", new string('x', 201), 2), DomainErrors.Validation.NameTooLong },
        { new CurrencyData("484", "Peso", null), CurrencyErrors.Validation.MinorUnitsInvalid },
        { new CurrencyData("484", "Peso", -1), CurrencyErrors.Validation.MinorUnitsInvalid },
        { new CurrencyData("484", "Peso", 5), CurrencyErrors.Validation.MinorUnitsInvalid },
    };

    [Theory]
    [MemberData(nameof(Invalid), DisableDiscoveryEnumeration = true)]
    public void Cada_dato_tiene_su_codigo_al_registrar_y_al_cambiar(CurrencyData data, string error)
    {
        var currency = Registered();

        Currency.Register(CurrencyCode.Create("MXN"), data, Ana).Error.Should().Be(error);
        currency.Change(data, Ana).Error.Should().Be(error);
        currency.Version.Should().Be(1);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    public void Los_decimales_van_de_cero_a_cuatro(int minorUnits) =>
        Registered().Change(Peso with { MinorUnits = minorUnits }, Ana).IsSuccess.Should().BeTrue();

    [Fact]
    public void Un_cambio_sube_la_version_y_vale_tambien_desactivada()
    {
        var currency = Registered();
        currency.Deactivate(inUse: false, Ana).IsSuccess.Should().BeTrue();

        currency.Change(new CurrencyData("999", "Peso", 0), Ana).IsSuccess.Should().BeTrue();

        currency.Version.Should().Be(3);
        currency.PersistedVersion.Should().Be(1);
        (currency.NumericCode.GetValue(), currency.Name.GetValue(), currency.MinorUnits.GetValue()).Should().Be(("999", "Peso", 0));
        currency.Status.Should().Be(CurrencyStatus.Inactive);
    }

    [Fact]
    public void Se_desactiva_y_se_reactiva_y_repetirlo_se_dice()
    {
        var currency = Registered();

        currency.Activate(Ana).Error.Should().Be(CurrencyErrors.AlreadyActive);
        currency.Deactivate(inUse: false, Ana).IsSuccess.Should().BeTrue();
        currency.Deactivate(inUse: true, Ana).Error.Should().Be(CurrencyErrors.AlreadyInactive);
        currency.Activate(Ana).IsSuccess.Should().BeTrue();
        currency.Version.Should().Be(3);
    }

    [Fact]
    public void No_se_desactiva_la_que_usa_un_pais()
    {
        var currency = Registered();

        currency.Deactivate(inUse: true, Ana).Error.Should().Be(CurrencyErrors.InUse);
        currency.Status.Should().Be(CurrencyStatus.Active);
    }

    [Fact]
    public void Sin_actor_no_se_escribe()
    {
        var nobody = ActorId.Create(null);

        Currency.Register(CurrencyCode.Create("MXN"), Peso, nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
        Registered().Change(Peso, nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
    }
}
