using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using static Mdm.Domain.Test.Parties.PartyMother;

namespace Mdm.Domain.Test.Parties;

/// <summary>La dirección de una sede sigue la escalera y el formato de su país, sea cual sea (ADR-MDM-002 D12 y D14).</summary>
public sealed class PartyAddressTest
{
    private static readonly Guid Place = Guid.NewGuid();
    private static readonly AddressPlace Comuna = new("CL", IsActive: true, IsAddressLevel: true);
    private static readonly AddressFacts Ladder = new() { HasLadder = true, Place = Comuna };

    private static EstablishmentData At(PostalAddress address) => Site() with { Address = address };

    private static PostalAddress Chile(Guid? place = null) => new("Av. Uno", "CL") { GeoPlaceId = place };

    private static Result<Guid> Open(PostalAddress address, AddressFacts facts) =>
        Registered().OpenEstablishment(Code.Create("S1"), At(address), Operation(new PartyFacts { Address = facts }));

    /// <summary>Cambia la dirección de una sede que ya estaba en <paramref name="before"/>.</summary>
    private static string? Change(PostalAddress before, PostalAddress after, AddressFacts facts)
    {
        var party = Registered();
        var open = before.GeoPlaceId is null ? new AddressFacts() : Ladder;
        var id = party.OpenEstablishment(Code.Create("S1"), At(before), Operation(new PartyFacts { Address = open })).Value;
        var result = party.ChangeEstablishment(id, At(after), Operation(new PartyFacts { Address = facts }));
        return result.IsFailure ? result.Error : null;
    }

    public static TheoryData<AddressPlace?, bool, string?> Places => new()
    {
        { Comuna, false, null },
        { null, false, AddressErrors.PlaceNotFound },
        { Comuna with { IsActive = false }, false, AddressErrors.PlaceNotActive },
        { Comuna with { IsAddressLevel = false }, false, AddressErrors.PlaceNotAddressLevel },
        { Comuna with { CountryCode = "PE" }, false, AddressErrors.PlaceCountryMismatch },
        { Comuna, true, AddressErrors.TextMismatch },
    };

    [Theory]
    [MemberData(nameof(Places))]
    public void El_lugar_existe_esta_activo_sirve_de_direccion_y_es_del_pais(AddressPlace? place, bool contradicts, string? error)
    {
        var result = Open(Chile(Place), new AddressFacts { HasLadder = true, Place = place, TextsContradictPlace = contradicts });

        (result.IsFailure ? result.Error : null).Should().Be(error);
    }

    [Fact]
    public void El_lugar_es_obligatorio_si_el_pais_tiene_escalera_y_no_por_ser_un_pais_concreto()
    {
        Open(Chile(), Ladder).Error.Should().Be(AddressErrors.PlaceRequired);
        Open(new PostalAddress("Av. Uno", "PE"), Ladder).Error.Should().Be(AddressErrors.PlaceRequired);
        Open(Chile() with { LocalityText = "Ñuñoa" }, new AddressFacts()).IsSuccess.Should().BeTrue();
        Open(Chile(), new AddressFacts { UnplacedTextError = PartyErrors.Validation.UbigeoRequiresPe }).Error.Should().Be(PartyErrors.Validation.UbigeoRequiresPe);
    }

    [Fact]
    public void Una_sede_no_pierde_su_lugar_pero_la_que_no_lo_tenia_puede_seguir_sin_el()
    {
        Change(Chile(Place), Chile(), Ladder).Should().Be(AddressErrors.PlaceRequired);
        Change(Chile(), Chile() with { Reference = "Puerta 2" }, Ladder).Should().BeNull();
        Change(Chile(), Chile(Place), Ladder).Should().BeNull();
    }

    [Fact]
    public void Un_lugar_o_un_pais_desactivados_despues_no_impiden_corregir_la_calle()
    {
        var inactive = Ladder with { Place = Comuna with { IsActive = false } };

        Change(Chile(Place), Chile(Place) with { Line2 = "Of. 3" }, inactive).Should().BeNull();
        Change(Chile(Place), Chile(Guid.NewGuid()), inactive).Should().Be(AddressErrors.PlaceNotActive);

        var party = Registered();
        var id = party.OpenEstablishment(Code.Create("S1"), At(Chile(Place)), Operation(new PartyFacts { Address = Ladder })).Value;
        var withoutChile = Operation(new PartyFacts { Address = Ladder }) with { Catalogs = Catalogs with { Countries = new HashSet<string> { "PE" } } };
        party.ChangeEstablishment(id, At(Chile(Place) with { Line2 = "Of. 3" }), withoutChile).IsSuccess.Should().BeTrue();
        party.ChangeEstablishment(id, At(Chile(Guid.NewGuid())), withoutChile).Error.Should().Be(AddressErrors.CountryUnknown);
    }

    [Fact]
    public void Lo_que_el_formato_exige_falta_o_no_segun_haya_lugar()
    {
        var all = new AddressFormat([.. AddressFormat.Generic.Fields.Select(f => f with { IsRequired = true })]);
        var free = new AddressFacts { Format = all };

        Open(Chile(), free).Error.Should().Be(AddressErrors.Validation.LocalityRequired);
        Open(Chile() with { LocalityText = "Ñuñoa" }, free).Error.Should().Be(AddressErrors.Validation.AdministrativeAreaRequired);
        Open(Chile(Place), Ladder with { Format = all }).Error.Should().Be(AddressErrors.Validation.PostalCodeRequired);
        Open(Chile(Place) with { PostalCode = "7750000" }, Ladder with { Format = all }).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void El_formato_ordena_las_partes_y_no_deja_huecos()
    {
        var values = new Dictionary<AddressField, string?>
        {
            [AddressField.Line1] = "Av. Uno", [AddressField.Line2] = " ", [AddressField.Locality] = "Ñuñoa", [AddressField.PostalCode] = "7750000",
        };
        var postalFirst = new AddressFormat([
            new(AddressField.Line1, 1, "Dirección"), new(AddressField.Line2, 2, "Complemento"),
            new(AddressField.PostalCode, 3, "Código postal"), new(AddressField.Locality, 3, "Comuna"),
        ]);

        postalFirst.Write(values).Should().Equal("Av. Uno", "7750000 Ñuñoa");
        AddressFormat.Generic.Write(values).Should().Equal("Av. Uno", "Ñuñoa", "7750000");
        AddressFormat.Generic.Requires(AddressField.Line1).Should().BeTrue();
        AddressFormat.Generic.Requires(AddressField.Locality).Should().BeFalse();
    }
}
