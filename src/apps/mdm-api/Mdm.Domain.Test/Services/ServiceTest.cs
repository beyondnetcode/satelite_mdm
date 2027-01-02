using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Services;
using static Mdm.Domain.Test.Services.ServiceMother;

namespace Mdm.Domain.Test.Services;

/// <summary>Reglas del servicio: alta, edición, activación con segunda persona y ciclo de vida (S-02 a S-12 de API-MDM-004, D-111).</summary>
public sealed class ServiceTest
{
    private static string? ErrorOf(Result result) => result.IsFailure ? result.Error : null;

    [Fact]
    public void Nace_en_borrador_con_el_codigo_normalizado_y_un_evento_por_cada_cosa()
    {
        var service = Service.Draft(new NewService(ServiceCode.Create("  dist  z5 "), Data(), [Usage(UsageKind.SALE, Tax(), Tax("CL", "CL_IVA"))]), By()).Value;

        (service.Code.GetValue(), service.Status, service.Version, service.PersistedVersion).Should().Be(("DIST-Z5", ServiceStatus.Draft, 4, 0));
        service.Events.Select(e => (e.Type, e.Version)).Should().Equal(
            (ServiceEventTypes.Drafted, 1), (ServiceEventTypes.UsageEnabled, 2), (ServiceEventTypes.TreatmentSet, 3), (ServiceEventTypes.TreatmentSet, 4));
        service.Usages.Should().ContainSingle().Which.EverActivated.Should().BeFalse();
    }

    [Theory]
    [InlineData("A")]
    [InlineData("-AB")]
    [InlineData("AÑO")]
    [InlineData("ABCDEFGHIJKLMNOPQRSTU")]
    public void El_codigo_tiene_de_dos_a_veinte_letras_numeros_o_guiones(string code) =>
        ErrorOf(Service.Draft(new NewService(ServiceCode.Create(code), Data(), [Usage()]), By())).Should().Be(ServiceErrors.CodeInvalid);

    public static TheoryData<string, string> Invalidos() => new()
    {
        { "nombre", DomainErrors.Validation.NameRequired },
        { "descripcion", ServiceErrors.Validation.InvoiceDescriptionTooLong },
        { "categoria", ServiceErrors.Validation.CategoryRequired },
        { "unidad", ServiceErrors.Validation.UnitRequired },
        { "vigencia", DomainErrors.Validation.ValidToBeforeValidFrom },
        { "categoria-ajena", ServiceErrors.CategoryUnknown },
        { "unidad-ajena", ServiceErrors.UnitUnknown },
        { "perfil-ajeno", ServiceErrors.ProfileUnknown },
        { "categoria-retirada", ServiceErrors.CategoryInactive },
        { "unidad-retirada", ServiceErrors.UnitInactive },
        { "perfil-retirado", ServiceErrors.ProfileInactive },
    };

    [Theory]
    [MemberData(nameof(Invalidos))]
    public void El_alta_y_la_edicion_comprueban_los_mismos_datos(string what, string error)
    {
        var data = what switch
        {
            "nombre" => Data() with { Name = " " },
            "descripcion" => Data() with { InvoiceDescription = new string('x', 251) },
            "categoria" => Data() with { CategoryCode = string.Empty },
            "unidad" => Data() with { UnitOfMeasureCode = string.Empty },
            "vigencia" => Data() with { ValidTo = new DateOnly(2025, 12, 31) },
            "categoria-ajena" => Data() with { CategoryCode = "NO" },
            "unidad-ajena" => Data() with { UnitOfMeasureCode = "NO" },
            "perfil-ajeno" => Data() with { AdditionalDataProfileCode = "NO" },
            "categoria-retirada" => Data() with { CategoryCode = "INSURANCE" },
            "unidad-retirada" => Data() with { UnitOfMeasureCode = "OLD" },
            _ => Data() with { AdditionalDataProfileCode = "VIEJO" },
        };
        var service = Draft().Value;

        ErrorOf(Draft(data)).Should().Be(error);
        ErrorOf(service.Change(data, By())).Should().Be(error);
        service.Version.Should().Be(3, "un cambio rechazado no toca nada");
    }

    [Fact]
    public void El_alta_necesita_un_uso_de_cada_clase_como_mucho_y_un_codigo_libre()
    {
        var code = ServiceCode.Create("DIST-Z5");

        ErrorOf(Service.Draft(new NewService(code, Data(), []), By())).Should().Be(ServiceErrors.Validation.UsagesCount);
        ErrorOf(Draft(null, Usage(), Usage())).Should().Be(ServiceErrors.UsageDuplicate);
        ErrorOf(Service.Draft(new NewService(code, Data(), [Usage()]), By() with { CodeTaken = true })).Should().Be(ServiceErrors.CodeNotUnique);
    }

    [Fact]
    public void Cada_dato_que_cambia_deja_su_evento_y_no_cambiar_nada_no_deja_ninguno()
    {
        var service = Draft().Value;
        service.Change(Data(), By()).IsSuccess.Should().BeTrue();
        service.Version.Should().Be(3);

        service.Change(
            new ServiceData("Otro", "CUSTOMS", "KG")
            {
                InvoiceDescription = "Servicio",
                AdditionalDataProfileCode = "CARGO",
                IsIntegrated = true,
                ValidFrom = new DateOnly(2026, 2, 1),
            },
            By()).IsSuccess.Should().BeTrue();

        service.Events.Skip(3).Select(e => e.Type).Should().Equal(
            ServiceEventTypes.Renamed, ServiceEventTypes.DescriptionChanged, ServiceEventTypes.CategoryChanged, ServiceEventTypes.UnitChanged,
            ServiceEventTypes.ProfileChanged, ServiceEventTypes.Changed, ServiceEventTypes.ValidityChanged);
        service.Version.Should().Be(10);
    }

    [Fact]
    public void Un_codigo_que_se_retiro_del_catalogo_se_conserva_al_editar_lo_demas()
    {
        var service = Draft().Value;
        var later = Catalogs with { Categories = new Dictionary<string, bool> { ["TRANSPORT"] = false }, Units = new Dictionary<string, bool> { ["DAY"] = false } };

        service.Change(Data() with { Name = "Otro" }, By(catalogs: later)).IsSuccess.Should().BeTrue();
        service.Data.Name.Should().Be("Otro");
    }

    [Fact]
    public void Una_vez_activado_no_cambian_la_unidad_ni_el_inicio_y_lo_integral_lo_cambia_quien_aprueba()
    {
        var service = Active();

        ErrorOf(service.Change(Data() with { UnitOfMeasureCode = "KG" }, By())).Should().Be(ServiceErrors.UnitLocked);
        ErrorOf(service.Change(Data() with { ValidFrom = null }, By())).Should().Be(ServiceErrors.ValidFromLocked);
        ErrorOf(service.Change(Data() with { IsIntegrated = true }, By())).Should().Be(ServiceErrors.ApproverRequired);
        service.Change(Data() with { Name = "Otro" }, By()).IsSuccess.Should().BeTrue();
        service.Change(Data() with { Name = "Otro", IsIntegrated = true }, By("bruno")).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Con_la_activacion_pedida_el_borrador_no_se_toca_hasta_que_se_retira()
    {
        var service = Requested();

        ErrorOf(service.Change(Data() with { Name = "Otro" }, By())).Should().Be(ServiceErrors.ActivationPending);
        ErrorOf(service.Discard(null, By())).Should().Be(ServiceErrors.ActivationPending);
        ErrorOf(service.RequestActivation(null, By())).Should().Be(ServiceErrors.ActivationPending);
        ErrorOf(service.BlockUsage(UsageKind.SALE, null, By("bruno"))).Should().Be(ServiceErrors.ActivationPending);

        service.WithdrawActivation("Falta un dato", By()).IsSuccess.Should().BeTrue();
        service.Events[^1].Detail.Reason.Should().Be("Falta un dato");
        service.Change(Data() with { Name = "Otro" }, By()).IsSuccess.Should().BeTrue();
        ErrorOf(service.WithdrawActivation(null, By())).Should().Be(ServiceErrors.ActivationNotRequested);
    }

    [Fact]
    public void Ni_quien_lo_dio_de_alta_ni_quien_pidio_la_activacion_la_decide()
    {
        var service = Draft().Value;
        ErrorOf(service.ApproveActivation(null, By("bruno"))).Should().Be(ServiceErrors.ActivationNotRequested);
        service.RequestActivation("Listo", By("bruno")).IsSuccess.Should().BeTrue();

        foreach (var involved in new[] { "ana", "bruno" })
        {
            ErrorOf(service.ApproveActivation(null, By(involved))).Should().Be(ServiceErrors.SelfApproval);
            ErrorOf(service.RejectActivation("No", By(involved))).Should().Be(ServiceErrors.SelfApproval);
        }

        service.RejectActivation("Falta el perfil", By("carla")).IsSuccess.Should().BeTrue();
        (service.Status, service.Request).Should().Be((ServiceStatus.Draft, null));
        service.RequestActivation(null, By("bruno")).IsSuccess.Should().BeTrue();
        service.ApproveActivation("Conforme", By("carla")).IsSuccess.Should().BeTrue();

        (service.Status, service.Request).Should().Be((ServiceStatus.Active, null));
        service.Activation.Should().Be(new FirstActivation(Now, "carla", "bruno"));
        service.Usages.Should().OnlyContain(u => u.EverActivated);
    }

    /// <summary>D-129: el creador, quien edita, quien pide y quien decide.</summary>
    [Fact]
    public void Quien_edito_el_borrador_tampoco_la_decide_aunque_se_retire_y_la_pida_otro()
    {
        var service = Draft().Value;
        service.Change(Data() with { Name = "Otro" }, By("beto")).IsSuccess.Should().BeTrue();
        service.RequestActivation(null, By("carla")).IsSuccess.Should().BeTrue();

        ErrorOf(service.ApproveActivation(null, By("beto"))).Should().Be(ServiceErrors.SelfApproval);
        ErrorOf(service.RejectActivation("No", By("beto"))).Should().Be(ServiceErrors.SelfApproval);
        service.WithdrawActivation(null, By("carla")).IsSuccess.Should().BeTrue();
        service.RequestActivation(null, By("carla")).IsSuccess.Should().BeTrue();
        ErrorOf(service.ApproveActivation(null, By("beto"))).Should().Be(ServiceErrors.SelfApproval, "retirar y volver a pedir no borra a quien editó");

        service.RejectActivation("Falta un dato", By("diana")).IsSuccess.Should().BeTrue();
        service.RequestActivation(null, By("carla")).IsSuccess.Should().BeTrue();
        service.ApproveActivation(null, By("diana")).IsSuccess.Should().BeTrue("rechazarla no es editar el borrador");
    }

    [Fact]
    public void Los_que_editaron_antes_de_leerlo_cuentan_igual()
    {
        var draft = Requested();
        var service = Service.Load(new ServiceSnapshot(draft.ServiceId, "DIST-Z5", draft.Data, draft.Status)
        {
            Audit = draft.Audit.GetValue(),
            Version = draft.Version,
            Usages = draft.Usages,
            Request = draft.Request,
            DraftEditors = ["beto"],
        });

        service.CheckSecondUser(ActorId.Create("beto")).Should().Be(ServiceErrors.SelfApproval);
        service.CheckSecondUser(ActorId.Create("diana")).Should().BeNull();
    }

    /// <summary>D-129: activar mira el mismo día que S-13, S-17 y S-19.</summary>
    [Fact]
    public void Un_tratamiento_que_vencio_ayer_no_vale_para_activar_aunque_cubriera_el_inicio()
    {
        NewUsage Until(DateOnly to) => Usage(UsageKind.SALE, Tax() with { Validity = new Validity(new DateOnly(2026, 1, 1), to) });
        var expired = Draft(null, Until(Today.AddDays(-1))).Value;

        var failed = expired.RequestActivation(null, By());

        failed.Error.Should().Be(ServiceErrors.RequirementsUnmet);
        failed.Details.Single(d => d.Key == "unmetRequirements").Value.Should().BeEquivalentTo(new[] { ActivationRequirements.TreatmentMissing });
        var lastDay = Draft(null, Until(Today)).Value;
        lastDay.RequestActivation(null, By()).IsSuccess.Should().BeTrue();
        ErrorOf(lastDay.ApproveActivation(null, By("bruno") with { Today = Today.AddDays(1) })).Should().Be(ServiceErrors.RequirementsUnmet, "venció mientras esperaba");
        lastDay.ApproveActivation(null, By("bruno")).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Si_aun_no_empieza_cuenta_el_tratamiento_de_su_inicio_y_un_codigo_desactivado_que_ya_vencio_no_estorba()
    {
        var start = Today.AddDays(30);
        var future = Draft(Data() with { ValidFrom = start }, Usage(UsageKind.SALE, Tax() with { Validity = new Validity(start, null) })).Value;
        future.RequestActivation(null, By()).IsSuccess.Should().BeTrue();
        future.ApproveActivation(null, By("bruno")).IsSuccess.Should().BeTrue();

        var renewed = Draft(null, Usage(
            UsageKind.SALE,
            Tax(detraction: "PE_037") with { Validity = new Validity(new DateOnly(2026, 1, 1), Today.AddDays(-1)) },
            Tax() with { Validity = new Validity(Today, null) })).Value;
        var later = Catalogs with { Detractions = new Dictionary<string, TaxCode> { ["PE_037"] = new("PE", false) } };
        renewed.RequestActivation(null, By(catalogs: later)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Lo_que_falta_para_activar_llega_con_todos_sus_motivos()
    {
        var service = Draft(Data() with { ValidFrom = null }, new NewUsage(UsageKind.SALE, null, []), Usage(UsageKind.PURCHASE)).Value;
        var later = Catalogs with { Categories = new Dictionary<string, bool>(), Units = new Dictionary<string, bool>(), Affectations = new Dictionary<string, TaxCode>() };

        var failed = service.RequestActivation(null, By(catalogs: later));

        failed.Error.Should().Be(ServiceErrors.RequirementsUnmet);
        failed.Details.Should().BeEquivalentTo(new Dictionary<string, object>
        {
            ["unmetRequirements"] = new[]
            {
                ActivationRequirements.ValidFromMissing, ActivationRequirements.CategoryInactive, ActivationRequirements.UnitInactive,
                ActivationRequirements.TreatmentMissing, ActivationRequirements.TaxCodeInactive,
            },
            ["usageKinds"] = new[] { "SALE" },
        });
        service.Request.Should().BeNull();
    }

    [Fact]
    public void Sin_ningun_uso_abierto_no_se_activa()
    {
        var service = Draft().Value;
        service.BlockUsage(UsageKind.SALE, null, By("bruno")).IsSuccess.Should().BeTrue();

        service.RequestActivation(null, By()).Details.Single(d => d.Key == "unmetRequirements").Value.Should().BeEquivalentTo(new[] { ActivationRequirements.NoOpenUsage });
    }

    [Fact]
    public void Si_un_catalogo_cambio_entre_la_solicitud_y_la_aprobacion_no_se_activa_y_la_solicitud_sigue()
    {
        var service = Requested();
        var later = Catalogs with { Categories = new Dictionary<string, bool> { ["TRANSPORT"] = false } };

        ErrorOf(service.ApproveActivation(null, By("bruno", later))).Should().Be(ServiceErrors.RequirementsUnmet);
        service.Request.Should().NotBeNull();
    }

    [Fact]
    public void Descontinuar_cierra_hoy_la_vigencia_que_seguia_abierta_y_conserva_la_que_ya_habia_acabado()
    {
        var open = In(ServiceStatus.Discontinued);
        var ended = Active();
        ended.Change(Data() with { ValidTo = new DateOnly(2026, 6, 30) }, By()).IsSuccess.Should().BeTrue();
        ended.Discontinue("Ya no se presta", By("bruno")).IsSuccess.Should().BeTrue();

        open.Data.ValidTo.Should().Be(Today);
        ended.Data.ValidTo.Should().Be(new DateOnly(2026, 6, 30));
        open.Events[^1].Detail.Reason.Should().Be("Ya no se presta");
    }

    [Theory]
    [InlineData(null)]
    [InlineData(90)]
    public void Descontinuar_uno_que_aun_no_empieza_lo_cierra_el_dia_en_que_empezaba(int? endsIn)
    {
        var start = Today.AddDays(30);
        var service = Draft(Data() with { ValidFrom = start, ValidTo = endsIn is { } days ? Today.AddDays(days) : null }).Value;
        service.RequestActivation(null, By()).IsSuccess.Should().BeTrue();
        service.ApproveActivation(null, By("bruno")).IsSuccess.Should().BeTrue();

        service.Discontinue("Ya no se presta", By("bruno")).IsSuccess.Should().BeTrue();

        (service.Data.ValidFrom, service.Data.ValidTo).Should().Be((start, start));
        service.IsCurrent(start).Should().BeFalse();
    }

    [Fact]
    public void Solo_se_usa_activo_y_dentro_de_su_vigencia()
    {
        Active().IsCurrent(Today).Should().BeTrue();
        Active().IsCurrent(new DateOnly(2025, 12, 31)).Should().BeFalse();
        Draft().Value.IsCurrent(Today).Should().BeFalse();
        In(ServiceStatus.Blocked).IsCurrent(Today).Should().BeFalse();
    }

    [Fact]
    public void Sin_autor_no_se_escribe()
    {
        ErrorOf(Draft().Value.Change(Data() with { Name = "Otro" }, By(string.Empty))).Should().Be(DomainErrors.Validation.ActorRequired);
        ErrorOf(Service.Draft(new NewService(ServiceCode.Create("AB"), Data(), [Usage()]), By(string.Empty))).Should().Be(DomainErrors.Validation.ActorRequired);
    }
}
