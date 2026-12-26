namespace Mdm.Application.Test.Parties;

using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Parties;
using Mdm.Domain.Geography;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Los textos de una dirección salen de su lugar; los nombres peruanos son solo de lectura.</summary>
public sealed class AddressTextsTest
{
    private static readonly Guid Id = Guid.NewGuid();

    private static PlaceNodeDto Miraflores => Node("PE", new CodeRefDto("UBIGEO-INEI", "150122"), "Lima", "Lima", "Miraflores");

    private static PlaceNodeDto Nunoa => Node("CL", new CodeRefDto("CUT-CL", "13120"), "Metropolitana de Santiago", "Santiago", "Ñuñoa");

    private static PlaceNodeDto Node(string country, CodeRefDto code, params string[] names) => new(
        new PlaceRefDto(Id, "AdministrativeDivision", "Active", 3, names[2], code), country, Guid.NewGuid(), country,
        [new(Guid.NewGuid(), "Country", "Active", 0, "País", null), Division(1, names[0]), Division(2, names[1])], 1);

    private static PlaceRefDto Division(int level, string name) => new(Guid.NewGuid(), "AdministrativeDivision", "Active", level, name, null);

    private static AddressFacts Facts(AddressInput input, PlaceNodeDto? place = null) =>
        AddressTexts.FactsOf(input, new AddressGeography(place is not null, AddressFormat.Generic, place, IsAddressLevel: true));

    [Fact]
    public void Con_lugar_se_publican_sus_nombres_y_el_ubigeo_solo_si_es_su_codigo()
    {
        var peru = AddressTexts.Publish(new PostalAddress("Av. Uno", "PE") { GeoPlaceId = Id }, Miraflores, AddressFormat.Generic);
        var chile = AddressTexts.Publish(new PostalAddress("Av. Uno", "CL") { GeoPlaceId = Id }, Nunoa, AddressFormat.Generic);

        (peru.Ubigeo, peru.Department, peru.Province, peru.District).Should().Be(("150122", "Lima", "Lima", "Miraflores"));
        (chile.Ubigeo, chile.Department, chile.Province, chile.District).Should().Be((null, "Metropolitana de Santiago", "Santiago", "Ñuñoa"));
        chile.GeoPlace!.CanonicalCode.Should().Be(new CodeRefDto("CUT-CL", "13120"));
        chile.LocalityText.Should().BeNull();
        chile.FormattedLines.Should().Equal("Av. Uno", "Ñuñoa", "Santiago, Metropolitana de Santiago");
    }

    [Fact]
    public void Sin_lugar_los_textos_libres_salen_tambien_con_los_nombres_anteriores()
    {
        var address = AddressTexts.Publish(
            new PostalAddress("Rua Um", "BR") { LocalityText = "Santos", AdministrativeAreaText = "São Paulo" }, null, AddressFormat.Generic);

        (address.District, address.Department, address.Ubigeo, address.Province).Should().Be(("Santos", "São Paulo", null, null));
        address.GeoPlace.Should().BeNull();
        address.FormattedLines.Should().Equal("Rua Um", "Santos", "São Paulo");
    }

    [Fact]
    public void Devolver_lo_que_se_leyo_no_contradice_al_lugar_y_otro_texto_si()
    {
        var read = new AddressInput("Av. Uno", "PE") { GeoPlaceId = Id, Ubigeo = "150122", Department = "Lima", Province = "Lima", District = "Miraflores" };

        Facts(read, Miraflores).Should().Match<AddressFacts>(f => !f.TextsContradictPlace && f.Place!.IsActive && f.HasLadder);
        Facts(read with { District = "Surco" }, Miraflores).TextsContradictPlace.Should().BeTrue();
        Facts(read with { LocalityText = "Miraflores" }, Miraflores).TextsContradictPlace.Should().BeTrue("con lugar no se copian sus nombres");
        Facts(read, Nunoa).TextsContradictPlace.Should().BeTrue();
    }

    [Fact]
    public void Sin_lugar_el_ubigeo_y_la_provincia_se_rechazan_en_vez_de_perderse()
    {
        Facts(new AddressInput("Av.", "BR") { Ubigeo = "150122" }).UnplacedTextError.Should().Be(PartyErrors.Validation.UbigeoRequiresPe);
        Facts(new AddressInput("Av.", "BR") { Province = "Santos" }).UnplacedTextError.Should().Be(PartyErrors.Validation.ProvinceRequiresPlace);
        Facts(new AddressInput("Av.", "BR") { District = "Santos" }).UnplacedTextError.Should().BeNull();
    }

    [Fact]
    public void La_entrada_anterior_vale_y_la_neutral_manda()
    {
        var legacy = new AddressInput("Rua Um", "BR") { District = " Santos ", Department = "São Paulo" };

        legacy.ToAddress().Should().Be(new PostalAddress("Rua Um", "BR") { LocalityText = "Santos", AdministrativeAreaText = "São Paulo" });
        (legacy with { LocalityText = "Guarujá" }).ToAddress().LocalityText.Should().Be("Guarujá");
        (legacy with { GeoPlaceId = Id }).ToAddress().Should().Be(new PostalAddress("Rua Um", "BR") { GeoPlaceId = Id });
    }
}
