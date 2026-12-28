using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using static Mdm.Domain.Test.Parties.PartyMother;

namespace Mdm.Domain.Test.Parties;

/// <summary>Clasificación con vigencia (INV-PTY-35) y sedes con propósito (INV-PTY-08 a INV-PTY-10 e INV-PTY-36).</summary>
public sealed class PartyClassificationAndSiteTest
{
    private static readonly DateOnly January = new(2026, 1, 1);

    private static NewClassification Form(string value = "PE-SA", DateOnly? from = null, bool replaces = false) =>
        new("LEGAL_FORM", value, from ?? January, replaces);

    private static Result<Guid> Open(Party party, string code, EstablishmentData data) => party.OpenEstablishment(Code.Create(code), data, Operation());

    [Fact]
    public void Una_clasificacion_nueva_solo_reemplaza_a_la_vigente_si_se_pide()
    {
        var party = Registered();
        var first = party.Classify(Form(), Operation()).Value;

        party.Classify(Form("PE-SAC", Today), Operation()).Error.Should().Be(PartyErrors.ClassificationOverlap);
        var second = party.Classify(Form("PE-SAC", Today, replaces: true), Operation()).Value;

        party.FindClassification(first)!.Validity.To.Should().Be(Today.AddDays(-1));
        party.FindClassification(second)!.Validity.Should().Be(new Validity(Today, null));
    }

    [Fact]
    public void Reemplazar_desde_el_mismo_dia_corrige_el_valor_y_conserva_el_id()
    {
        var party = Registered();
        var first = party.Classify(Form(), Operation()).Value;

        party.Classify(Form("PE-SAC", replaces: true), Operation()).Value.Should().Be(first);

        party.Classifications.Should().ContainSingle().Which.Value.Should().Be("PE-SAC");
    }

    [Fact]
    public void No_se_reemplaza_una_que_empieza_despues()
    {
        var party = Registered();
        party.Classify(Form(from: Today), Operation());

        party.Classify(Form("PE-SAC", January, replaces: true), Operation()).Error.Should().Be(PartyErrors.ClassificationOverlap);
    }

    [Fact]
    public void Una_clasificacion_termina_una_vez_y_exige_valores_del_catalogo()
    {
        var party = Registered();
        var id = party.Classify(Form(), Operation()).Value;

        party.EndClassification(id, Today, Operation()).IsSuccess.Should().BeTrue();

        party.EndClassification(id, Today, Operation()).Error.Should().Be(PartyErrors.ClassificationAlreadyEnded);
        party.EndClassification(Guid.NewGuid(), Today, Operation()).Error.Should().Be(PartyErrors.NotFound);
        party.Classify(Form("NOPE", Today.AddDays(1)), Operation()).Error.Should().Be(PartyErrors.ClassificationValueUnknown);
        party.Classify(Form() with { SchemeCode = "NOPE" }, Operation()).Error.Should().Be(PartyErrors.ClassificationSchemeUnknown);
    }

    [Fact]
    public void Solo_una_sede_activa_es_la_propuesta_para_cada_uso()
    {
        var party = Registered();
        var billing = new EstablishmentPurpose(AddressPurpose.BILLING, true);
        var first = Open(party, "S1", Site(billing)).Value;

        Open(party, "S2", Site(billing)).Error.Should().Be(PartyErrors.PurposeDefaultExists);
        var second = Open(party, "S2", Site(billing with { IsDefault = false }, new EstablishmentPurpose(AddressPurpose.DELIVERY, true))).Value;
        party.ChangeEstablishment(second, Site(billing), Operation()).Error.Should().Be(PartyErrors.PurposeDefaultExists);

        party.DeactivateEstablishment(first, Operation()).IsSuccess.Should().BeTrue();
        party.ChangeEstablishment(second, Site(billing), Operation()).IsSuccess.Should().BeTrue("la otra ya no está activa");
        party.ReactivateEstablishment(first, Operation()).Error.Should().Be(PartyErrors.PurposeDefaultExists);
    }

    [Fact]
    public void Editar_sin_propositos_conserva_los_que_tenia_y_una_lista_vacia_los_quita()
    {
        var party = Registered();
        var id = Open(party, "S1", Site(new EstablishmentPurpose(AddressPurpose.FISCAL, true))).Value;

        party.ChangeEstablishment(id, Site() with { Purposes = null, Name = "Otra" }, Operation());
        party.FindEstablishment(id)!.Purposes.Should().ContainSingle();
        party.FindEstablishment(id)!.Data.Name.Should().Be("Otra");

        party.ChangeEstablishment(id, Site(), Operation());
        party.FindEstablishment(id)!.Purposes.Should().BeEmpty();
    }

    [Fact]
    public void Hay_una_sola_sede_principal_y_el_codigo_de_una_cerrada_sigue_ocupado()
    {
        var party = Registered();
        var principal = Site() with { IsPrincipal = true };
        var first = Open(party, "s1", principal).Value;

        Open(party, "S2", principal).Error.Should().Be(PartyErrors.PrincipalExists);
        party.CloseEstablishment(first, Operation()).IsSuccess.Should().BeTrue();

        party.FindEstablishment(first).Should().Match<Establishment>(e => e.IsClosed && !e.IsActive && e.Closure!.By == "ana");
        Open(party, "S1", Site()).Error.Should().Be(PartyErrors.EstablishmentCodeNotUnique);
        Open(party, "S2", principal).IsSuccess.Should().BeTrue();
        party.CloseEstablishment(first, Operation()).Error.Should().Be(PartyErrors.EstablishmentClosed);
        party.ReactivateEstablishment(first, Operation()).Error.Should().Be(PartyErrors.EstablishmentClosed);
        party.ChangeEstablishment(first, Site(), Operation()).Error.Should().Be(PartyErrors.EstablishmentClosed);
    }

    [Fact]
    public void Una_sede_se_desactiva_y_reactiva_una_vez()
    {
        var party = Registered();
        var id = Open(party, "S1", Site()).Value;

        party.ReactivateEstablishment(id, Operation()).Error.Should().Be(PartyErrors.EstablishmentAlreadyActive);
        party.DeactivateEstablishment(id, Operation()).IsSuccess.Should().BeTrue();
        party.DeactivateEstablishment(id, Operation()).Error.Should().Be(PartyErrors.EstablishmentAlreadyInactive);
        party.ReactivateEstablishment(id, Operation()).IsSuccess.Should().BeTrue();
        party.Version.Should().Be(4);
    }

    [Fact]
    public void El_tipo_y_el_pais_de_una_sede_salen_del_catalogo()
    {
        var party = Registered();

        Open(party, "S1", Site() with { KindCode = "NOPE" }).Error.Should().Be(PartyErrors.EstablishmentKindUnknown);
        Open(party, "S1", Site() with { KindCode = "HEAD_OFFICE" }).Error.Should().Be(PartyErrors.EstablishmentKindNotSupported);
        Open(party, "S1", Site() with { Address = new PostalAddress("Calle", "XX") }).Error.Should().Be(AddressErrors.CountryUnknown);
        party.ChangeEstablishment(Guid.NewGuid(), Site(), Operation()).Error.Should().Be(PartyErrors.NotFound);
        party.DeactivateEstablishment(Guid.NewGuid(), Operation()).Error.Should().Be(PartyErrors.NotFound);
        party.ReactivateEstablishment(Guid.NewGuid(), Operation()).Error.Should().Be(PartyErrors.NotFound);
        party.CloseEstablishment(Guid.NewGuid(), Operation()).Error.Should().Be(PartyErrors.NotFound);
    }
}
