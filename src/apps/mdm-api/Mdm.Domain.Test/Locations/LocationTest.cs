using FluentAssertions;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;

namespace Mdm.Domain.Test.Locations;

/// <summary>Reglas de la ubicación (ADR-MDM-003).</summary>
public sealed class LocationTest
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly Guid Place = Guid.NewGuid();
    private static readonly Guid Sap = Guid.NewGuid();

    private static readonly LocationCatalogs Catalogs = new(new HashSet<string> { "WAREHOUSE", "SITE" }, new HashSet<string> { "PE", "CL" });

    private static readonly AddressFacts District = new() { HasLadder = true, Place = new AddressPlace("PE", IsActive: true, IsAddressLevel: true) };

    private static readonly GeoPoint Gate = new(-12.05m, -77.13m)
    {
        Precision = GeoPrecision.Exact,
        Source = GeoPointSource.Manual,
        CapturedAt = new DateTimeOffset(2026, 6, 1, 0, 0, 0, TimeSpan.Zero),
    };

    private static readonly GeoPoint Geocoded = Gate with { Source = GeoPointSource.Geocoded, SourceCode = "GEO" };

    private static LocationOperation Storable => Operation() with { Catalogs = Catalogs with { StorableSources = new HashSet<string> { "GEO" } } };

    private static Location Geolocated(GeoPoint point) => Location.Register(Code.Create("X"), Warehouse with { Point = point }, Storable).Value;

    private static LocationData Warehouse => new("Almacén Callao", "WAREHOUSE", "PE")
    {
        GeoPlaceId = Place,
        Lines = new AddressLines("Av. Argentina 100"),
        Validity = new Validity(Today, null),
    };

    private static LocationOperation Operation(LocationFacts? facts = null) =>
        new(ActorId.Create("ana"), Today, Catalogs, facts ?? new LocationFacts { Address = District });

    private static Location Registered(LocationData? data = null) => Location.Register(Code.Create("alm 1"), data ?? Warehouse, Operation()).Value;

    private static string ErrorOf(LocationData data, LocationFacts? facts = null) => Location.Register(Code.Create("X"), data, Operation(facts)).Error;

    [Fact]
    public void Nace_activa_en_la_version_1_y_con_la_direccion_en_su_pais_y_lugar()
    {
        var location = Registered();

        location.Version.Should().Be(1);
        location.Status.Should().Be(LocationStatus.Active);
        location.Code.GetValue().Should().Be("ALM_1");
        location.Data.Address.Should().Be(new PostalAddress("Av. Argentina 100", "PE") { GeoPlaceId = Place });
    }

    [Fact]
    public void Un_punto_geocodificado_dice_su_fuente_y_su_licencia_permite_conservarlo()
    {
        var geocoded = Gate with { Source = GeoPointSource.Geocoded, SourceCode = "GEO" };
        var storable = Operation() with { Catalogs = Catalogs with { StorableSources = new HashSet<string> { "GEO" } } };

        ErrorOf(Warehouse with { Point = geocoded with { SourceCode = null } }).Should().Be(LocationErrors.Validation.PointSourceCodeRequired);
        ErrorOf(Warehouse with { Point = Gate with { SourceCode = "GEO" } }).Should().Be(LocationErrors.Validation.PointSourceCodeNotAllowed);
        ErrorOf(Warehouse with { Point = geocoded }).Should().Be(LocationErrors.PointSourceNotStorable);

        var location = Location.Register(Code.Create("X"), Warehouse with { Point = geocoded }, storable).Value;
        location.Change(Warehouse with { Name = "Otro", Point = geocoded }, Operation()).IsSuccess.Should().BeTrue("el punto ya guardado no se vuelve a mirar");
        location.Data.Point!.SourceCode.Should().Be("GEO");
    }

    [Theory]
    [InlineData("Av. Argentina 200", null)]
    [InlineData("Av. Argentina 100", "07001")]
    public void El_punto_geocodificado_se_quita_si_cambia_la_direccion_que_lo_situo(string line1, string? postalCode)
    {
        var location = Geolocated(Geocoded);
        var lines = new AddressLines(line1) { PostalCode = postalCode };

        // La hora repetida con más decimales de los que guarda la base sigue siendo la misma.
        var repeated = Geocoded with { CapturedAt = Geocoded.CapturedAt.AddTicks(4_000) };
        location.Change(Warehouse with { Lines = lines, Point = repeated }, Storable).IsSuccess.Should().BeTrue();

        location.Data.Point.Should().BeNull();
    }

    [Fact]
    public void La_segunda_linea_y_la_referencia_no_quitan_el_punto_geocodificado()
    {
        var location = Geolocated(Geocoded);
        var lines = new AddressLines("Av. Argentina 100") { Line2 = "Oficina 3", Reference = "Puerta 3" };

        location.Change(Warehouse with { Lines = lines, Point = Geocoded }, Storable).IsSuccess.Should().BeTrue();

        location.Data.Point.Should().Be(Geocoded);
    }

    [Fact]
    public void Al_cambiar_el_lugar_tambien_se_quita_el_punto_geocodificado()
    {
        var location = Geolocated(Geocoded);

        location.Change(Warehouse with { GeoPlaceId = Guid.NewGuid(), Point = Geocoded }, Storable).IsSuccess.Should().BeTrue();

        location.Data.Point.Should().BeNull();
    }

    [Fact]
    public void Al_cambiar_la_direccion_se_respeta_un_punto_nuevo_y_el_que_no_salio_de_ella()
    {
        var moved = Warehouse with { Lines = new AddressLines("Av. Argentina 200") };
        var again = Geocoded with { CapturedAt = Geocoded.CapturedAt.AddDays(1) };

        foreach (var (saved, sent) in new[] { (Geocoded, again), (Geocoded, Geocoded with { Latitude = -12.06m }), (Gate, Gate) })
        {
            var location = Geolocated(saved);
            location.Change(moved with { Point = sent }, Storable).IsSuccess.Should().BeTrue();
            location.Data.Point.Should().Be(sent);
        }
    }

    [Fact]
    public void Hace_falta_un_lugar_una_direccion_o_un_punto()
    {
        var bare = new LocationData("Pozo", "SITE", "PE") { Validity = new Validity(Today, null) };

        ErrorOf(bare).Should().Be(LocationErrors.Validation.PositionRequired);
        Location.Register(Code.Create("X"), bare with { Point = Gate }, Operation(new LocationFacts())).IsSuccess.Should().BeTrue("un punto basta");
    }

    [Fact]
    public void Sin_direccion_el_lugar_puede_ser_de_cualquier_nivel_y_con_ella_no()
    {
        var facts = new LocationFacts { Address = District with { Place = new AddressPlace("PE", IsActive: true, IsAddressLevel: false) } };

        Location.Register(Code.Create("X"), Warehouse with { Lines = null }, Operation(facts)).IsSuccess.Should().BeTrue();
        ErrorOf(Warehouse, facts).Should().Be(AddressErrors.PlaceNotAddressLevel);
    }

    [Fact]
    public void Se_rechazan_el_tipo_y_el_pais_desconocidos_y_el_codigo_repetido()
    {
        ErrorOf(Warehouse with { TypeCode = "CASTLE" }).Should().Be(LocationErrors.TypeUnknown);
        ErrorOf(Warehouse with { CountryCode = "ZZ" }).Should().Be(AddressErrors.CountryUnknown);
        ErrorOf(Warehouse, new LocationFacts { Address = District, CodeTaken = true }).Should().Be(LocationErrors.CodeNotUnique);
    }

    [Fact]
    public void Corregir_no_cambia_el_pais_ni_quita_la_direccion()
    {
        var location = Registered();

        location.Change(Warehouse with { CountryCode = "CL" }, Operation()).Error.Should().Be(LocationErrors.CountryImmutable);
        location.Change(Warehouse with { Lines = null }, Operation()).Error.Should().Be(LocationErrors.AddressImmutable);
        location.Version.Should().Be(1);

        location.Change(Warehouse with { Lines = new AddressLines("Av. Argentina 200"), Point = Gate }, Operation()).IsSuccess.Should().BeTrue();
        location.Version.Should().Be(2);
        location.Data.Address!.Line1.Should().Be("Av. Argentina 200");
    }

    [Fact]
    public void Un_tipo_retirado_lo_conserva_quien_ya_lo_tenia()
    {
        var location = Registered();
        var retired = Operation() with { Catalogs = Catalogs with { Types = new HashSet<string> { "SITE" } } };

        location.Change(Warehouse with { Name = "Otro" }, retired).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void La_que_la_contiene_existe_y_no_forma_un_ciclo()
    {
        var location = Registered();
        var parent = Guid.NewGuid();
        var data = Warehouse with { ParentLocationId = parent };

        location.Change(data, Operation()).Error.Should().Be(LocationErrors.ParentNotFound);
        location.Change(data, Operation(new LocationFacts { Address = District, ParentChain = [parent, location.LocationId] })).Error.Should().Be(LocationErrors.ParentCycle);
        location.Change(data with { ParentLocationId = location.LocationId }, Operation()).Error.Should().Be(LocationErrors.ParentCycle);
        location.Change(data, Operation(new LocationFacts { Address = District, ParentChain = [parent] })).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Desactivada_o_fuera_de_vigencia_no_admite_usos_nuevos()
    {
        var location = Registered(Warehouse with { Validity = new Validity(Today, Today.AddDays(1)) });

        location.IsUsableOn(Today).Should().BeTrue();
        location.IsUsableOn(Today.AddDays(2)).Should().BeFalse();
        location.Activate(Operation()).Error.Should().Be(LocationErrors.AlreadyActive);
        location.Deactivate(Operation()).IsSuccess.Should().BeTrue();
        location.IsUsableOn(Today).Should().BeFalse();
        location.Deactivate(Operation()).Error.Should().Be(LocationErrors.AlreadyInactive);
    }

    [Theory]
    [InlineData("4006381333931", true)]
    [InlineData("4006381333932", false)]
    [InlineData("400638133393", false)]
    [InlineData("40063813339 1", false)]
    public void Un_GLN_tiene_trece_digitos_y_su_verificador(string value, bool valid) => LocationSchemes.IsGln(value).Should().Be(valid);

    [Fact]
    public void Cada_identificador_cumple_su_esquema()
    {
        var location = Registered();
        var validity = new Validity(Today, null);
        string? Add(LocationIdentifierKey key, bool taken = false) =>
            location.AddIdentifier(key, validity, Operation(new LocationFacts { IdentifierTaken = taken, ExternalSystem = new(true, true) })) is { IsFailure: true } r ? r.Error : null;

        Add(new LocationIdentifierKey("OTHER", "1", null)).Should().Be(LocationErrors.Validation.SchemeInvalid);
        Add(new LocationIdentifierKey("ERP", "PLT-1", null)).Should().Be(LocationErrors.Validation.ExternalSystemRequired);
        Add(new LocationIdentifierKey("INTERNAL", "A1", Sap)).Should().Be(LocationErrors.Validation.ExternalSystemNotAllowed);
        Add(new LocationIdentifierKey("GLN", "123", null)).Should().Be(LocationErrors.Validation.GlnInvalid);
        Add(new LocationIdentifierKey("INTERNAL", "A1", null), taken: true).Should().Be(LocationErrors.IdentifierDuplicate);
        location.Version.Should().Be(1);

        Add(new LocationIdentifierKey("ERP", "PLT-1", Sap)).Should().BeNull();
        Add(new LocationIdentifierKey("GLN", "4006381333931", null)).Should().BeNull();
        location.Identifiers.Should().HaveCount(2);
        location.Version.Should().Be(3);
    }

    [Theory]
    [InlineData(null, null, ExternalReferenceErrors.SystemUnknown)]
    [InlineData(false, true, ExternalReferenceErrors.SystemInactive)]
    [InlineData(true, false, ExternalReferenceErrors.SystemNotReferenceable)]
    public void El_codigo_de_un_ERP_es_de_un_sistema_que_el_tenant_tiene_y_usa(bool? active, bool? references, string error)
    {
        var location = Registered();
        var facts = new LocationFacts { IdentifierTaken = true, ExternalSystem = active is null ? null : new ExternalSystemState(active.Value, references!.Value) };

        location.AddIdentifier(new LocationIdentifierKey("ERP", "PLT-1", Sap), new Validity(Today, null), Operation(facts)).Error.Should().Be(error);
        location.Identifiers.Should().BeEmpty();
    }

    [Fact]
    public void Un_identificador_se_termina_una_sola_vez()
    {
        var location = Registered();
        var id = location.AddIdentifier(new LocationIdentifierKey("INTERNAL", "A1", null), new Validity(Today, null), Operation()).Value;

        location.EndIdentifier(Guid.NewGuid(), Today, Operation()).Error.Should().Be(LocationErrors.NotFound);
        location.EndIdentifier(id, Today, Operation()).IsSuccess.Should().BeTrue();
        location.FindIdentifier(id)!.Validity.To.Should().Be(Today);
        location.EndIdentifier(id, Today, Operation()).Error.Should().Be(LocationErrors.IdentifierAlreadyEnded);
    }
}
