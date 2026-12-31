using FluentAssertions;
using Mdm.Domain.Regional;
using Mdm.Domain.Kernel;

namespace Mdm.Domain.Test.Regional;

public sealed class RegionalSettingsTest
{
    internal static readonly RegionalSettingsInput Chile = new(
        ["CLP", "USD"], ["America/Santiago", "Pacific/Easter"], "es-CL", "metric", 1, "h23");

    [Fact]
    public void Unos_valores_validos_conservan_su_orden()
    {
        var settings = RegionalSettings.Create(Chile).Value;

        settings.CurrencyCodes.Should().Equal("CLP", "USD");
        settings.TimeZones.Should().Equal("America/Santiago", "Pacific/Easter");
        settings.MeasurementSystem.Should().Be(MeasurementSystem.Metric);
        settings.ClockCycle.Should().Be(ClockCycle.H23);
    }

    [Fact]
    public void Dos_configuraciones_con_los_mismos_valores_son_la_misma_aunque_la_zona_llegue_en_minusculas()
    {
        var settings = RegionalSettings.Create(Chile).Value;

        settings.Equals(RegionalSettings.Create(Chile with { TimeZones = ["america/santiago", "Pacific/Easter"] }).Value).Should().BeTrue();
        settings.Equals(RegionalSettings.Create(Chile with { CurrencyCodes = ["USD", "CLP"] }).Value).Should().BeFalse("el orden importa");
    }

    public static TheoryData<string, string[]> MonedasInvalidas() => new()
    {
        { DomainErrors.Validation.CurrenciesRequired, [] },
        { DomainErrors.Validation.UnknownCurrency, ["clp"] },
        { DomainErrors.Validation.UnknownCurrency, ["CLPP"] },
        { DomainErrors.Validation.UnknownCurrency, ["CLP\n"] },
        { DomainErrors.Validation.UnknownCurrency, ["CLP", "CLP"] },
        { DomainErrors.Validation.UnknownCurrency, ["CLP", null!] },
        { DomainErrors.Validation.UnknownCurrency, ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "GGG", "HHH", "III", "JJJ", "KKK"] },
    };

    [Theory]
    [MemberData(nameof(MonedasInvalidas))]
    public void Una_lista_de_monedas_invalida_se_rechaza(string error, string[] codes) =>
        RegionalSettings.Create(Chile with { CurrencyCodes = codes }).Error.Should().Be(error);

    public static TheoryData<string, string[]> ZonasInvalidas() => new()
    {
        { DomainErrors.Validation.TimeZonesRequired, [] },
        { DomainErrors.Validation.UnknownTimeZone, ["America/Atlantida"] },
        { DomainErrors.Validation.UnknownTimeZone, [""] },
        { DomainErrors.Validation.UnknownTimeZone, ["../etc/passwd"] },
        { DomainErrors.Validation.UnknownTimeZone, [null!] },
        { DomainErrors.Validation.UnknownTimeZone, ["America/Lima", "America/Lima"] },
        { DomainErrors.Validation.UnknownTimeZone, ["America/Lima", "america/lima"] },
        { DomainErrors.Validation.UnknownTimeZone, [new string('A', 65)] },
    };

    [Theory]
    [MemberData(nameof(ZonasInvalidas))]
    public void Una_lista_de_zonas_invalida_se_rechaza(string error, string[] zones) =>
        RegionalSettings.Create(Chile with { TimeZones = zones }).Error.Should().Be(error);

    [Fact]
    public void Un_nombre_de_zona_de_Windows_se_rechaza_porque_no_es_de_la_base_IANA() =>
        RegionalSettings.Create(Chile with { TimeZones = ["Eastern Standard Time"] }).Error
            .Should().Be(DomainErrors.Validation.UnknownTimeZone);

    [Theory]
    [InlineData("es")]
    [InlineData("zh-Hant-TW")]
    [InlineData("es-419")]
    [InlineData("ca-ES-valencia")]
    [InlineData("ar-EG-u-nu-latn")]
    public void Una_etiqueta_BCP_47_bien_formada_se_acepta(string locale) =>
        RegionalSettings.Create(Chile with { FormatLocale = locale }).IsSuccess.Should().BeTrue();

    [Theory]
    [InlineData("")]
    [InlineData("e")]
    [InlineData("es_CL")]
    [InlineData("es-")]
    [InlineData("español")]
    [InlineData("es-CL\n")]
    [InlineData("es-CL-valencia-valencia-valencia-val1")]
    public void Una_etiqueta_mal_formada_se_rechaza(string locale) =>
        RegionalSettings.Create(Chile with { FormatLocale = locale }).Error.Should().Be(DomainErrors.Validation.UnknownLocale);

    [Fact]
    public void Medidas_semana_y_reloj_solo_admiten_los_literales_del_contrato()
    {
        RegionalSettings.Create(Chile with { MeasurementSystem = "Metric" }).Error.Should().Be(DomainErrors.Validation.MeasurementSystemInvalid);
        RegionalSettings.Create(Chile with { WeekStart = 0 }).Error.Should().Be(DomainErrors.Validation.WeekStartInvalid);
        RegionalSettings.Create(Chile with { WeekStart = 6 }).IsSuccess.Should().BeTrue();
        RegionalSettings.Create(Chile with { ClockCycle = "24h" }).Error.Should().Be(DomainErrors.Validation.ClockCycleInvalid);
    }
}
