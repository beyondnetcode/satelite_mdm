using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using static Mdm.Domain.Test.Services.ServiceMother;

namespace Mdm.Domain.Test.Services;

/// <summary>Usos y tratamientos tributarios (S-13 a S-20 de API-MDM-004, D-111).</summary>
public sealed class ServiceUsageTest
{
    private static readonly DateOnly Start = new(2026, 1, 1);

    private static string? ErrorOf(Result result) => result.IsFailure ? result.Error : null;

    private static TreatmentRef First(Service service) => new(UsageKind.SALE, service.FindUsage(UsageKind.SALE)!.Treatments[0].Id);

    private static TreatmentData From(DateOnly from, DateOnly? to = null) => Tax() with { Validity = new Validity(from, to) };

    public static TheoryData<string, string> Invalidos() => new()
    {
        { "pais", ServiceErrors.CountryUnsupported },
        { "afectacion", ServiceErrors.AffectationUnknown },
        { "afectacion-de-otro-pais", ServiceErrors.AffectationUnknown },
        { "detraccion", ServiceErrors.DetractionUnknown },
        { "detraccion-de-otro-pais", ServiceErrors.DetractionUnknown },
        { "afectacion-retirada", ServiceErrors.AffectationInactive },
        { "detraccion-retirada", ServiceErrors.DetractionInactive },
        { "solapado", ServiceErrors.TreatmentOverlap },
        { "sin-afectacion", ServiceErrors.Validation.AffectationRequired },
        { "vigencia", DomainErrors.Validation.ValidToBeforeValidFrom },
    };

    [Theory]
    [MemberData(nameof(Invalidos))]
    public void Un_tratamiento_se_comprueba_igual_al_anadirlo_solo_o_con_su_uso(string what, string error)
    {
        var treatment = what switch
        {
            "pais" => Tax("BR", "BR_1"),
            "afectacion" => Tax(code: "PE_77"),
            "afectacion-de-otro-pais" => Tax(code: "CL_IVA"),
            "detraccion" => Tax(detraction: "PE_777"),
            "detraccion-de-otro-pais" => Tax("CL", "CL_IVA", "PE_037"),
            "afectacion-retirada" => Tax(code: "PE_99"),
            "detraccion-retirada" => Tax(detraction: "PE_000"),
            "sin-afectacion" => Tax(code: string.Empty),
            "vigencia" => From(Start, Start.AddDays(-1)),
            _ => From(Today),
        };
        var service = Draft().Value;

        ErrorOf(service.AddTreatment(UsageKind.SALE, treatment, By())).Should().Be(error);
        ErrorOf(service.AddUsage(Usage(UsageKind.PURCHASE, Tax(), treatment), By())).Should().Be(error);
        service.Version.Should().Be(3);
    }

    [Fact]
    public void Los_de_paises_distintos_conviven_y_los_de_uno_van_uno_detras_de_otro()
    {
        var service = Draft(null, Usage(UsageKind.SALE, From(Start, new DateOnly(2026, 6, 30)))).Value;

        service.AddTreatment(UsageKind.SALE, From(new DateOnly(2026, 7, 1)), By()).IsSuccess.Should().BeTrue();
        service.AddTreatment(UsageKind.SALE, Tax("CL", "CL_IVA"), By()).IsSuccess.Should().BeTrue();
        service.FindUsage(UsageKind.SALE)!.Treatments.Should().HaveCount(3);
        ErrorOf(service.AddTreatment(UsageKind.PURCHASE, Tax(), By())).Should().Be(ServiceErrors.NotFound);
    }

    [Fact]
    public void El_rol_del_proveedor_solo_va_en_la_compra_y_es_de_los_del_catalogo()
    {
        var service = Draft(null, Usage(), Usage(UsageKind.PURCHASE)).Value;
        string? Change(UsageKind kind, string? role) => ErrorOf(service.ChangeSupplierRole(kind, role, By()));

        Change(UsageKind.SALE, "CARRIER").Should().Be(ServiceErrors.SupplierRoleOnlyPurchase);
        Change(UsageKind.PURCHASE, "NADIE").Should().Be(ServiceErrors.SupplierRoleUnknown);
        Change(UsageKind.PURCHASE, "RETIRED").Should().Be(ServiceErrors.SupplierRoleInactive);
        Change(UsageKind.PURCHASE, "CARRIER").Should().BeNull();
        var version = service.Version;
        Change(UsageKind.PURCHASE, "CARRIER").Should().BeNull();
        service.Version.Should().Be(version, "repetir el mismo rol no cambia nada");
        Change(UsageKind.PURCHASE, null).Should().BeNull();
        service.FindUsage(UsageKind.PURCHASE)!.SupplierRoleTypeCode.Should().BeNull();
    }

    [Fact]
    public void Un_uso_se_anade_una_vez_y_en_uno_publicado_lo_hace_quien_aprueba_con_su_tributacion()
    {
        var service = Active();
        var purchase = Usage(UsageKind.PURCHASE);

        ErrorOf(service.AddUsage(purchase, By())).Should().Be(ServiceErrors.ApproverRequired);
        ErrorOf(service.AddUsage(Usage(), By("bruno"))).Should().Be(ServiceErrors.UsageDuplicate);
        var untaxed = service.AddUsage(new NewUsage(UsageKind.PURCHASE, null, [From(Today.AddDays(1))]), By("bruno"));
        untaxed.Error.Should().Be(ServiceErrors.RequirementsUnmet);
        untaxed.Details.Single(d => d.Key == "usageKinds").Value.Should().BeEquivalentTo(new[] { "PURCHASE" });
        service.AddUsage(purchase, By("bruno")).IsSuccess.Should().BeTrue();

        service.FindUsage(UsageKind.PURCHASE)!.EverActivated.Should().BeTrue();
        ErrorOf(service.RemoveUsage(UsageKind.PURCHASE, By("bruno"))).Should().Be(ServiceErrors.UsageWasActivated);
    }

    [Fact]
    public void Un_uso_que_nunca_estuvo_activo_se_retira_si_queda_otro()
    {
        var service = Draft(null, Usage(), Usage(UsageKind.PURCHASE)).Value;

        service.RemoveUsage(UsageKind.PURCHASE, By()).IsSuccess.Should().BeTrue();
        ErrorOf(service.RemoveUsage(UsageKind.PURCHASE, By())).Should().Be(ServiceErrors.NotFound);
        ErrorOf(service.RemoveUsage(UsageKind.SALE, By())).Should().Be(ServiceErrors.UsageLastOne);
    }

    [Fact]
    public void Un_uso_se_bloquea_sin_tocar_el_otro()
    {
        var service = Active(Usage(), Usage(UsageKind.PURCHASE));

        service.BlockUsage(UsageKind.SALE, "Revisión", By("bruno")).IsSuccess.Should().BeTrue();
        ErrorOf(service.BlockUsage(UsageKind.SALE, null, By("bruno"))).Should().Be(ServiceErrors.UsageAlreadyBlocked);
        (service.Status, service.FindUsage(UsageKind.PURCHASE)!.Status).Should().Be((ServiceStatus.Active, UsageStatus.Open));
        service.UnblockUsage(UsageKind.SALE, null, By("bruno")).IsSuccess.Should().BeTrue();
        ErrorOf(service.UnblockUsage(UsageKind.SALE, null, By("bruno"))).Should().Be(ServiceErrors.UsageNotBlocked);
    }

    [Fact]
    public void Un_uso_publicado_no_se_queda_sin_su_ultimo_tratamiento_vigente()
    {
        var service = Active();
        var (current, yesterday) = (First(service), new TreatmentEnd(Today.AddDays(-1), null));

        ErrorOf(service.EndTreatment(current, yesterday, By())).Should().Be(ServiceErrors.ApproverRequired);
        ErrorOf(service.EndTreatment(current, yesterday, By("bruno"))).Should().Be(ServiceErrors.TreatmentLastCurrent);
        service.AddTreatment(UsageKind.SALE, Tax("CL", "CL_IVA"), By("bruno")).IsSuccess.Should().BeTrue();
        service.EndTreatment(current, yesterday, By("bruno")).IsSuccess.Should().BeTrue();
        ErrorOf(service.EndTreatment(current, new TreatmentEnd(Today, null), By("bruno"))).Should().Be(ServiceErrors.TreatmentAlreadyEnded);
        ErrorOf(service.RemoveTreatment(current, By("bruno"))).Should().Be(ServiceErrors.NotDraft);
    }

    [Fact]
    public void Un_uso_publicado_no_se_desbloquea_sin_tributacion_y_con_ella_si()
    {
        var service = Active();
        service.BlockUsage(UsageKind.SALE, null, By("bruno")).IsSuccess.Should().BeTrue();
        service.EndTreatment(First(service), new TreatmentEnd(Today.AddDays(-1), null), By("bruno")).IsSuccess.Should().BeTrue("el uso está bloqueado");
        var version = service.Version;

        var untaxed = service.UnblockUsage(UsageKind.SALE, null, By("bruno"));

        untaxed.Error.Should().Be(ServiceErrors.RequirementsUnmet);
        untaxed.Details.ToDictionary(d => d.Key, d => d.Value).Should().BeEquivalentTo(new Dictionary<string, object>
        {
            ["unmetRequirements"] = new[] { ActivationRequirements.TreatmentMissing },
            ["usageKinds"] = new[] { "SALE" },
        });
        (service.Version, service.FindUsage(UsageKind.SALE)!.Status).Should().Be((version, UsageStatus.Blocked));
        service.AddTreatment(UsageKind.SALE, From(Today), By("bruno")).IsSuccess.Should().BeTrue();
        service.UnblockUsage(UsageKind.SALE, null, By("bruno")).IsSuccess.Should().BeTrue();
    }

    /// <summary>D-129: un uso bloqueado en el borrador se publica por primera vez al desbloquearlo.</summary>
    [Theory]
    [InlineData("PE_10")]
    [InlineData("PE_037")]
    public void Un_uso_no_se_publica_por_primera_vez_con_un_codigo_desactivado_y_uno_ya_publicado_si_se_desbloquea(string withdrawn)
    {
        var service = Draft(null, Usage(), Usage(UsageKind.PURCHASE, Tax(detraction: "PE_037"))).Value;
        service.BlockUsage(UsageKind.PURCHASE, null, By()).IsSuccess.Should().BeTrue();
        service.RequestActivation(null, By()).IsSuccess.Should().BeTrue();
        service.ApproveActivation(null, By("bruno")).IsSuccess.Should().BeTrue();
        service.BlockUsage(UsageKind.SALE, null, By("bruno")).IsSuccess.Should().BeTrue();
        var later = Catalogs with
        {
            Affectations = new Dictionary<string, TaxCode> { ["PE_10"] = new("PE", withdrawn != "PE_10") },
            Detractions = new Dictionary<string, TaxCode> { ["PE_037"] = new("PE", withdrawn != "PE_037") },
        };
        var version = service.Version;

        var unmet = service.UnblockUsage(UsageKind.PURCHASE, null, By("bruno", later));

        unmet.Error.Should().Be(ServiceErrors.RequirementsUnmet);
        unmet.Details.ToDictionary(d => d.Key, d => d.Value).Should().BeEquivalentTo(new Dictionary<string, object>
        {
            ["unmetRequirements"] = new[] { ActivationRequirements.TaxCodeInactive },
            ["usageKinds"] = new[] { "PURCHASE" },
        });
        service.Version.Should().Be(version);
        service.UnblockUsage(UsageKind.SALE, null, By("bruno", later)).IsSuccess.Should().BeTrue("ya se publicó: conserva sus códigos");
        service.UnblockUsage(UsageKind.PURCHASE, null, By("bruno")).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Un_uso_de_un_borrador_se_desbloquea_sin_tributacion()
    {
        var service = Draft().Value;
        service.BlockUsage(UsageKind.SALE, null, By()).IsSuccess.Should().BeTrue();
        service.RemoveTreatment(First(service), By()).IsSuccess.Should().BeTrue();

        service.UnblockUsage(UsageKind.SALE, null, By()).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void En_un_servicio_que_aun_no_empieza_cuenta_el_dia_de_su_inicio()
    {
        var start = Today.AddDays(30);
        var service = Draft(Data() with { ValidFrom = start }, Usage(UsageKind.SALE, From(Start))).Value;
        service.RequestActivation(null, By()).IsSuccess.Should().BeTrue();
        service.ApproveActivation(null, By("bruno")).IsSuccess.Should().BeTrue();
        string? End(DateOnly to) => ErrorOf(service.EndTreatment(First(service), new TreatmentEnd(to, null), By("bruno")));
        string? Add(DateOnly from, DateOnly? to = null) => ErrorOf(service.AddUsage(Usage(UsageKind.PURCHASE, From(from, to)), By("bruno")));

        End(Today).Should().Be(ServiceErrors.TreatmentLastCurrent, "hoy rige, pero el servicio empezaría sin él");
        Add(Start, start.AddDays(-1)).Should().Be(ServiceErrors.RequirementsUnmet);
        Add(start).Should().BeNull("hoy no rige, pero el servicio empieza con él");
        End(start).Should().BeNull();
    }

    [Fact]
    public void Vencer_hoy_el_ultimo_vale_porque_hoy_todavia_rige_y_ya_no_se_alarga()
    {
        var service = Active();

        service.EndTreatment(First(service), new TreatmentEnd(Today, "Cambio de régimen"), By("bruno")).IsSuccess.Should().BeTrue();
        ErrorOf(service.EndTreatment(First(service), new TreatmentEnd(Today.AddDays(1), null), By("bruno"))).Should().Be(PartyErrors.Validation.ValidToAfterCurrentValidTo);
        ErrorOf(service.EndTreatment(First(service), new TreatmentEnd(Start.AddDays(-1), null), By("bruno"))).Should().Be(DomainErrors.Validation.ValidToBeforeValidFrom);
    }

    [Fact]
    public void En_un_borrador_un_tratamiento_se_borra()
    {
        var service = Draft().Value;

        service.RemoveTreatment(First(service), By()).IsSuccess.Should().BeTrue();
        service.FindUsage(UsageKind.SALE)!.Treatments.Should().BeEmpty();
        ErrorOf(service.RemoveTreatment(new TreatmentRef(UsageKind.SALE, Guid.NewGuid()), By())).Should().Be(ServiceErrors.NotFound);
    }

    [Fact]
    public void Un_servicio_terminado_es_de_solo_lectura()
    {
        foreach (var (status, error) in new[] { (ServiceStatus.Discontinued, ServiceErrors.Discontinued), (ServiceStatus.Discarded, ServiceErrors.Discarded) })
        {
            var service = In(status);
            var version = service.Version;

            ErrorOf(service.Change(Data() with { Name = "Otro", ValidTo = service.Data.ValidTo }, By("bruno"))).Should().Be(error);
            ErrorOf(service.AddUsage(Usage(UsageKind.PURCHASE), By("bruno"))).Should().Be(error);
            ErrorOf(service.BlockUsage(UsageKind.SALE, null, By("bruno"))).Should().Be(error);
            ErrorOf(service.RemoveTreatment(First(service), By("bruno"))).Should().Be(error);
            ErrorOf(service.WithdrawActivation(null, By("bruno"))).Should().Be(error);
            service.Version.Should().Be(version);
        }
    }

    [Fact]
    public void Un_uso_trae_como_mucho_diez_tratamientos_por_peticion() =>
        Service.CheckForm(new NewUsage(UsageKind.SALE, null, [.. Enumerable.Repeat(Tax(), 11)])).Should().Be(ServiceErrors.Validation.TreatmentsTooMany);
}
