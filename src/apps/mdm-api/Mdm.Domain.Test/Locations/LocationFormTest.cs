using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Locations;

/// <summary>La ubicación rechaza por sí misma un dato mal formado, sin depender de quien la llame (D-088).</summary>
public sealed class LocationFormTest
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly LocationCatalogs Catalogs = new(new HashSet<string> { "SITE" }, new HashSet<string> { "PE" });

    private static readonly GeoPoint Gate = new(-12.05m, -77.13m)
    {
        Precision = GeoPrecision.Exact,
        Source = GeoPointSource.Manual,
        CapturedAt = DateTimeOffset.UnixEpoch,
    };

    private static readonly LocationData Site = new("Pozo", "SITE", "PE") { Point = Gate, Validity = new Validity(Today, null) };

    public static TheoryData<string, LocationData> Malformed => new()
    {
        { DomainErrors.Validation.NameRequired, Site with { Name = " " } },
        { DomainErrors.Validation.NameTooLong, Site with { Name = new string('x', 201) } },
        { LocationErrors.Validation.TypeCodeRequired, Site with { TypeCode = "" } },
        { PartyErrors.Validation.CountryCodeInvalid, Site with { CountryCode = "pe" } },
        { AddressErrors.Validation.GeoPlaceIdInvalid, Site with { GeoPlaceId = Guid.Empty } },
        { LocationErrors.Validation.ParentIdInvalid, Site with { ParentLocationId = Guid.Empty } },
        { PartyErrors.Validation.ValidToBeforeValidFrom, Site with { Validity = new Validity(Today, Today.AddDays(-1)) } },
        { LocationErrors.Validation.LatitudeInvalid, Site with { Point = Gate with { Latitude = -999 } } },
        { LocationErrors.Validation.LongitudeInvalid, Site with { Point = Gate with { Longitude = 181 } } },
        { LocationErrors.Validation.ElevationInvalid, Site with { Point = Gate with { ElevationMeters = 9001 } } },
        { LocationErrors.Validation.PointSourceCodeRequired, Site with { Point = Gate with { Source = GeoPointSource.Geocoded } } },
        { AddressErrors.Validation.Line1Required, Site with { Lines = new AddressLines("") } },
        { AddressErrors.Validation.TextTooLong, Site with { Lines = new AddressLines("Uno") { PostalCode = new string('1', 21) } } },
        { LocationErrors.Validation.PositionRequired, Site with { Point = null } },
    };

    private static LocationOperation Operation(string actor = "ana") => new(ActorId.Create(actor), Today, Catalogs, new LocationFacts());

    [Theory]
    [MemberData(nameof(Malformed))]
    public void Un_dato_mal_formado_no_entra_ni_en_el_alta_ni_en_un_cambio(string error, LocationData data)
    {
        Location.Register(Code.Create("X"), data, Operation()).Error.Should().Be(error);

        var location = Location.Register(Code.Create("X"), Site, Operation()).Value;
        location.Change(data, Operation()).Error.Should().Be(error);
        location.Version.Should().Be(1);
        location.Data.Should().Be(Site);
    }

    [Fact]
    public void Sin_codigo_o_sin_actor_no_hay_ubicacion()
    {
        Location.Register(Code.Create(" "), Site, Operation()).Error.Should().Be(DomainErrors.Validation.CodeRequired);
        Location.Register(Code.Create("X"), Site, Operation("")).Error.Should().Be(DomainErrors.Validation.ActorRequired);
        Location.Register(Code.Create("X"), Site, Operation()).Value.Deactivate(Operation("")).Error.Should().Be(DomainErrors.Validation.ActorRequired);
    }

    [Fact]
    public void Un_identificador_no_termina_antes_de_empezar()
    {
        var location = Location.Register(Code.Create("X"), Site, Operation()).Value;
        var id = location.AddIdentifier(new LocationIdentifierKey(LocationSchemes.Internal, "A-1", null), new Validity(Today, null), Operation()).Value;

        location.EndIdentifier(id, Today.AddDays(-1), Operation()).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        location.AddIdentifier(new LocationIdentifierKey(LocationSchemes.Internal, "", null), new Validity(Today, null), Operation())
            .Error.Should().Be(PartyErrors.Validation.IdentifierValueRequired);
    }

    [Fact]
    public void Una_fila_guardada_se_lee_aunque_hoy_no_valiera()
    {
        var saved = new LocationSnapshot(Guid.NewGuid(), "X", Site with { Name = "" }, LocationStatus.Active)
        {
            Audit = Location.Register(Code.Create("X"), Site, Operation()).Value.Audit.GetValue(),
            Version = 3,
        };

        var location = Location.Load(saved);

        location.Data.Name.Should().BeEmpty();
        location.Deactivate(Operation()).IsSuccess.Should().BeTrue("un dato antiguo no impide las demás operaciones");
    }
}
