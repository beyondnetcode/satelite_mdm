using System.Globalization;
using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.TaxCatalogs;

namespace Mdm.Domain.Test.TaxCatalogs;

/// <summary>Reglas de los tipos de afectación y de los códigos de detracción (SC-16 a SC-25 de API-MDM-004, D-119).</summary>
public sealed class TaxCatalogEntryTest
{
    private static readonly DateTimeOffset Now = new(2026, 12, 31, 15, 0, 0, TimeSpan.Zero);
    private static readonly TaxCatalogOperation Ana = new(ActorId.Create("ana"), Now);
    private static readonly TaxCatalogOperation Bruno = new(ActorId.Create("bruno"), Now.AddDays(1));

    private static DetractionRate Rate(decimal percent, string from, string? to = null) =>
        new(percent, new Validity(DateOnly.Parse(from, CultureInfo.InvariantCulture), to is null ? null : DateOnly.Parse(to, CultureInfo.InvariantCulture)));

    private static NewTaxCatalogEntry New(string? code = "PE-019", string? official = "019") =>
        new(TaxCatalogKind.DetractionCode, "PE", TaxCatalogCode.Create(code))
        {
            OfficialCode = OfficialTaxCode.Create(official),
            Name = Name.Create("Arrendamiento de bienes muebles"),
            Status = TaxCatalogStatus.Inactive,
        };

    private static TaxCatalogEntry Registered(params DetractionRate[] rates) => TaxCatalogEntry.Register(New() with { Rates = RateSchedule.Create(rates) }, Ana).Value;

    private static TaxCatalogChange Change(params DetractionRate[] rates) => new(Name.Create("Otro nombre"), null, RateSchedule.Create(rates));

    [Fact]
    public void Nace_en_el_estado_pedido_con_los_codigos_normalizados_y_los_tramos_en_orden()
    {
        var entry = TaxCatalogEntry.Register(
            New(" pe-019 ", " 19a ") with { Rates = RateSchedule.Create([Rate(4, "2026-12-01"), Rate(10, "2018-04-01", "2026-11-30")]) }, Ana).Value;

        (entry.Key, entry.OfficialCode.GetValue()).Should().Be((new TaxCatalogKey(TaxCatalogKind.DetractionCode, "PE", "PE-019"), "19A"));
        (entry.Status, entry.Version, entry.FirstActivation).Should().Be((TaxCatalogStatus.Inactive, 1, null));
        entry.Rates.Select(r => r.RatePercent).Should().Equal(10, 4);
    }

    [Theory]
    [InlineData("019")]
    [InlineData("CL-019")]
    [InlineData("PE-")]
    [InlineData("PE--1")]
    [InlineData("PE-Ñ")]
    public void El_codigo_lleva_delante_su_pais(string code)
    {
        TaxCatalogEntry.Register(New(code), Ana).Error.Should().Be("detraction_code.code_invalid");
        TaxCatalogEntry.Register(New(code) with { Kind = TaxCatalogKind.TaxAffectationType }, Ana).Error.Should().Be("tax_affectation_type.code_invalid");
    }

    [Fact]
    public void El_codigo_oficial_son_letras_y_digitos() => TaxCatalogEntry.Register(New(official: "1-0"), Ana).Error.Should().Be("detraction_code.official_code_invalid");

    [Theory]
    [InlineData("-0.01")]
    [InlineData("100.01")]
    [InlineData("12.345")]
    public void La_tasa_va_de_cero_a_cien_con_dos_decimales(string percent)
    {
        var rate = Rate(decimal.Parse(percent, CultureInfo.InvariantCulture), "2026-01-01");

        Registered().Change(Change(rate), Ana).Error.Should().Be(TaxCatalogErrors.RateInvalid);
        RateSchedule.Create([Rate(0, "2026-01-01", "2026-01-01"), Rate(100, "2026-01-02")]).FirstErrorCode().Should().BeNull();
        RateSchedule.Create([Rate(12.500m, "2026-01-01")]).FirstErrorCode().Should().BeNull();
    }

    /// <summary>Los dos extremos rigen: el que empieza el día en que otro termina se pisa con él. Un hueco entre tramos sí vale.</summary>
    [Theory]
    [InlineData("2026-06-30", true)]
    [InlineData("2026-07-01", false)]
    [InlineData("2026-09-01", false)]
    public void Dos_tramos_no_rigen_el_mismo_dia(string second, bool overlaps)
    {
        var result = Registered().Change(Change(Rate(4, second), Rate(10, "2026-01-01", "2026-06-30")), Ana);

        (result.IsFailure ? result.Error : null).Should().Be(overlaps ? TaxCatalogErrors.RatesOverlap : null);
    }

    [Fact]
    public void Un_tramo_sin_fin_se_pisa_con_cualquiera_posterior_y_uno_no_termina_antes_de_empezar()
    {
        RateSchedule.Create([Rate(10, "2026-01-01"), Rate(4, "2030-01-01")]).FirstErrorCode().Should().Be(TaxCatalogErrors.RatesOverlap);
        RateSchedule.Create([Rate(10, "2026-01-01"), Rate(4, "2026-01-01", "2026-01-01")]).FirstErrorCode().Should().Be(TaxCatalogErrors.RatesOverlap);
        RateSchedule.Create([Rate(10, "2026-01-02", "2026-01-01")]).FirstErrorCode().Should().Be(DomainErrors.Validation.ValidToBeforeValidFrom);
    }

    [Fact]
    public void Un_cambio_reemplaza_los_tramos_y_puede_cambiar_el_estado_en_la_misma_version()
    {
        var entry = Registered(Rate(10, "2018-04-01"));

        entry.Change(Change(Rate(4, "2026-12-01")) with { Status = TaxCatalogStatus.Active, Code = TaxCatalogCode.Create("pe-019") }, Bruno).IsSuccess.Should().BeTrue();

        (entry.Name.GetValue(), entry.Status, entry.Version, entry.PersistedVersion).Should().Be(("Otro nombre", TaxCatalogStatus.Active, 2, 1));
        entry.Rates.Should().Equal(Rate(4, "2026-12-01"));
        entry.FirstActivation.Should().Be(new FirstTaxActivation(Bruno.Now, "bruno"));
        entry.Change(Change(), Ana).IsSuccess.Should().BeTrue();
        entry.Rates.Should().BeEmpty();
    }

    [Fact]
    public void El_codigo_no_cambia_y_un_fallo_no_toca_nada()
    {
        var entry = Registered(Rate(10, "2018-04-01"));

        entry.Change(Change(Rate(200, "2026-12-01")) with { Code = TaxCatalogCode.Create("PE-020") }, Ana).Error.Should().Be("detraction_code.code_immutable");
        entry.Change(Change() with { Name = Name.Create(" ") }, Ana).Error.Should().Be(DomainErrors.Validation.NameRequired);

        (entry.Version, entry.Rates.Count, entry.Name.GetValue()).Should().Be((1, 1, "Arrendamiento de bienes muebles"));
    }

    [Fact]
    public void Solo_la_primera_activacion_se_anota()
    {
        var entry = Registered();

        entry.Deactivate(Ana).Error.Should().Be("detraction_code.already_inactive");
        entry.Activate(Ana).IsSuccess.Should().BeTrue();
        entry.Activate(Ana).Error.Should().Be("detraction_code.already_active");
        entry.Deactivate(Ana).IsSuccess.Should().BeTrue();
        entry.Activate(Bruno).IsSuccess.Should().BeTrue();

        (entry.Version, entry.FirstActivation).Should().Be((4, new FirstTaxActivation(Now, "ana")));
        TaxCatalogEntry.Register(New() with { Status = TaxCatalogStatus.Active }, Bruno).Value.FirstActivation!.By.Should().Be("bruno");
    }

    /// <summary>G-807: la marca vale para lo que se contrastó; el estado no es parte de eso.</summary>
    [Fact]
    public void Contrastarlo_dice_quien_y_cuando_y_cambiar_el_estado_no_lo_retira()
    {
        var entry = Registered(Rate(10, "2018-04-01"));
        var same = new TaxCatalogChange(entry.Name, TaxCatalogStatus.Active, RateSchedule.Create([Rate(10.00m, "2018-04-01")]));

        entry.Verification.Should().BeNull();
        entry.Verify(Ana).IsSuccess.Should().BeTrue();
        entry.Verify(Bruno).Error.Should().Be("detraction_code.already_verified");
        entry.Activate(Bruno).IsSuccess.Should().BeTrue();
        entry.Deactivate(Bruno).IsSuccess.Should().BeTrue();
        entry.Change(same, Bruno).IsSuccess.Should().BeTrue();

        (entry.Version, entry.Verification).Should().Be((5, new TaxVerification(Ana.Now, "ana")));
    }

    [Theory]
    [InlineData("Otro nombre", 10, "2018-04-01/")]
    [InlineData("Arrendamiento de bienes muebles", 4, "2018-04-01/")]
    [InlineData("Arrendamiento de bienes muebles", 10, "2018-04-02/")]
    [InlineData("Arrendamiento de bienes muebles", 10, "2018-04-01/2018-12-31")]
    public void Cambiar_el_nombre_o_un_tramo_retira_la_marca_y_se_puede_volver_a_contrastar(string name, int percent, string days)
    {
        var entry = Registered(Rate(10, "2018-04-01"));
        entry.Verify(Ana).IsSuccess.Should().BeTrue();

        var (from, to) = (days.Split('/')[0], days.Split('/')[1]);
        entry.Change(new TaxCatalogChange(Name.Create(name), null, RateSchedule.Create([Rate(percent, from, to.Length == 0 ? null : to)])), Bruno).IsSuccess.Should().BeTrue();

        entry.Verification.Should().BeNull();
        entry.Verify(Bruno).IsSuccess.Should().BeTrue();
        entry.Verification.Should().Be(new TaxVerification(Bruno.Now, "bruno"));
    }

    [Fact]
    public void Un_cambio_rechazado_no_retira_la_marca()
    {
        var entry = Registered(Rate(10, "2018-04-01"));
        entry.Verify(Ana).IsSuccess.Should().BeTrue();

        entry.Change(Change(Rate(200, "2018-04-01")), Bruno).IsFailure.Should().BeTrue();

        (entry.Version, entry.Verification!.By).Should().Be((2, "ana"));
    }

    /// <summary>La auditoría lo nombra con este identificador: si cambiara, los asientos anteriores quedarían sueltos.</summary>
    [Fact]
    public void Su_identificador_sale_del_catalogo_y_del_codigo_y_no_cambia()
    {
        var key = new TaxCatalogKey(TaxCatalogKind.DetractionCode, "PE", "PE-019");

        Registered().EntryId.Should().Be(TaxCatalogEntry.IdOf(key)).And.Be(new Guid("918a44d4-3e81-6d67-d34e-ebbd2c7d5f43"));
        TaxCatalogEntry.IdOf(key with { Kind = TaxCatalogKind.TaxAffectationType }).Should().NotBe(TaxCatalogEntry.IdOf(key));
    }

    [Fact]
    public void Sin_actor_no_se_escribe() =>
        Registered().Activate(new TaxCatalogOperation(ActorId.Create(null), Now)).Error.Should().Be(DomainErrors.Validation.ActorRequired);
}
