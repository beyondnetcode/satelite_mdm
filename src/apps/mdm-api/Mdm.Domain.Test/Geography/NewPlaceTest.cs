using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;

namespace Mdm.Domain.Test.Geography;

/// <summary>D-117: qué país, división o localidad se registra a mano, dónde se mueve un lugar y qué código se le añade.</summary>
public sealed class NewPlaceTest
{
    private static readonly SourceCitation Inei = new("INEI", "2026");
    private static readonly Guid Country = Guid.NewGuid();
    private static readonly PlaceParent Peru = new(Country, PlaceType.Country, PlaceStatus.Active, "PE") { CountryId = Country, Level = 0 };
    private static readonly PlaceParent Province = new(Guid.NewGuid(), PlaceType.AdministrativeDivision, PlaceStatus.Active, "PE/25/2504") { CountryId = Country, Level = 2 };
    private static readonly PlaceScheme Ubigeo = new("UBIGEO-INEI", "^[0-9]{2}([0-9]{2}){0,2}$", CodePrefixRule.ParentValue) { CountryId = Country, AppliesTo = [PlaceType.AdministrativeDivision] };
    private static readonly PlaceScheme Iso = new("ISO-3166-2", "^[A-Z]{2}-[A-Z0-9]{1,3}$", CodePrefixRule.CountryAlpha2) { AppliesTo = [PlaceType.AdministrativeDivision] };
    private static readonly LevelFacts District = new(true) { SchemeCode = "UBIGEO-INEI", CodeLength = 6 };
    private static readonly NewCodeFacts Known = new(Ubigeo) { ParentValue = "2504" };
    private static readonly MoveFacts Leaf = new(false, false) { Prefixes = new Dictionary<string, string> { ["UBIGEO-INEI"] = "2504" } };

    private static NewPlace Named(string name) => new(name, "es") { ValidFrom = new DateOnly(2026, 1, 1), Source = Inei };

    private static NewDivision Division(string code, string scheme = "UBIGEO-INEI") => new(Named("Alto Purús"), new SuccessionCode(scheme, code));

    private static GeoPlaceState Stored => GeoPlace.RegisterDivision(Division("250402"), Province, (District, Known)).Value.State with { Version = 5 };

    private static string? ErrorOf(Result result) => result.IsFailure ? result.Error : null;

    private static string? ErrorOf(Result<GeoPlace> result) => result.IsFailure ? result.Error : null;

    [Fact]
    public void Una_division_entra_en_el_nivel_siguiente_con_su_codigo_y_su_nombre()
    {
        var district = GeoPlace.RegisterDivision(Division("250402"), Province, (District, Known)).Value.State;

        district.Should().Match<GeoPlaceState>(s => s.Type == PlaceType.AdministrativeDivision && s.Level == 3 && s.Path == "PE/25/2504/250402" && s.ParentId == Province.Id
            && s.CountryId == Country && s.Version == 1 && s.Trade == null && s.ValidFrom == new DateOnly(2026, 1, 1));
        district.Names.Should().ContainSingle(n => n.LanguageCode == "es" && n.Kind == PlaceNameKind.Official && n.IsPreferred && n.ValidFrom == district.ValidFrom);
        district.Codes.Should().ContainSingle(c => c.SchemeCode == "UBIGEO-INEI" && c.Value == "250402");
        GeoPlace.RegisterDivision(Division("26"), Peru, (District with { CodeLength = null }, Known with { ParentValue = null })).Value.State.Level.Should().Be(1, "el país no tiene código en ese esquema");
    }

    public static TheoryData<string, string, PlaceParent?, LevelFacts, NewCodeFacts> Divisiones_que_no_se_admiten() => new()
    {
        { SuccessionErrors.ParentNotFound, "250402", null, District, Known },
        { SuccessionErrors.ParentLevelInvalid, "250402", Province with { Type = PlaceType.Locality, Level = null }, District, Known },
        { PlaceErrors.LadderMissing, "250402", Province, new LevelFacts(false), Known },
        { SuccessionErrors.ParentLevelInvalid, "250402", Province, new LevelFacts(true), Known },
        { SuccessionErrors.ParentLevelInvalid, "250402", Province, District with { SchemeCode = "CUT-CL" }, Known },
        { SuccessionErrors.SchemeUnknown, "250402", Province, District, new NewCodeFacts(Scheme: null) },
        { SuccessionErrors.CodeInvalidFormat, "25040", Province, District, Known },
        { SuccessionErrors.CodeHierarchyMismatch, "250302", Province, District, Known },
        { SuccessionErrors.CodeHierarchyMismatch, "2504", Province, District, Known },
        { DomainErrors.Geography.PlaceHistorical, "250402", Province with { Status = PlaceStatus.Historical }, District, Known },
        { SuccessionErrors.ParentInactive, "250402", Province with { Status = PlaceStatus.Inactive }, District, Known },
        { SuccessionErrors.PendingReview, "250402", Province with { IsEnding = true }, District, Known },
        { SuccessionErrors.CodeDuplicate, "250402", Province, District, Known with { IsTaken = true } },
    };

#pragma warning disable S107 // El error y todo de lo que depende.
    [Theory]
    [MemberData(nameof(Divisiones_que_no_se_admiten))]
    public void Una_division_mal_colgada_o_mal_codificada_no_se_registra(string error, string code, PlaceParent? parent, LevelFacts level, NewCodeFacts facts) =>
#pragma warning restore S107
        ErrorOf(GeoPlace.RegisterDivision(Division(code), parent, (level, facts))).Should().Be(error);

    [Fact]
    public void Una_localidad_no_tiene_codigo_y_su_ruta_sale_de_su_nombre()
    {
        var locality = GeoPlace.RegisterLocality(Named("Puerto  Ñaupe (Alto)"), Province, new SiblingFacts(false, [])).Value.State;

        locality.Should().Match<GeoPlaceState>(s => s.Type == PlaceType.Locality && s.Level == null && s.Path == "PE/25/2504/PUERTO-NAUPE-ALTO" && s.Codes.Count == 0);
        ErrorOf(GeoPlace.RegisterLocality(Named("X"), Province, new SiblingFacts(true, []))).Should().Be(PlaceErrors.NameDuplicate);
        ErrorOf(GeoPlace.RegisterLocality(Named("X"), Province with { Type = PlaceType.Locality }, new SiblingFacts(true, []))).Should().Be(SuccessionErrors.ParentLevelInvalid);
        ErrorOf(GeoPlace.RegisterLocality(Named("X"), Province with { Status = PlaceStatus.Inactive }, new SiblingFacts(true, []))).Should().Be(SuccessionErrors.ParentInactive);
    }

    [Theory]
    [InlineData("LIMA", "LIMA")]
    [InlineData("LIMA", "LIMA-3", "LIMA", "LIMA-2")]
    [InlineData("PERTH", "PERTH-2")]
    [InlineData("ABCDEFGHIJKLMNOPQRSTUVWXYZ-ABCDEFGH", "ABCDEFGHIJKLMNOPQRSTUVWXYZ-ABCDEF-2", "ABCDEFGHIJKLMNOPQRSTUVWXYZ-ABCDEFGH")]
    public void El_tramo_repetido_lleva_numero_y_nunca_parece_un_puerto_del_pais(string segment, string expected, params string[] taken) =>
        LocalitySegment.FirstFree(segment, taken, "PE").Should().Be(expected);

    [Theory]
    [InlineData("¿¡ 東京 !?", "LOCALIDAD")]
    [InlineData("Villa María del Perpetuo Socorro de los Andes", "VILLA-MARIA-DEL-PERPETUO-SOCORRO-DE")]
    public void El_tramo_cabe_en_la_ruta_y_nunca_esta_vacio(string name, string expected) => LocalitySegment.Of(name).Should().Be(expected);

    [Theory]
    [InlineData("Uruguay Oriental", 2)]
    [InlineData("URUGUAY", 1)]
    [InlineData(null, 1)]
    public void Un_pais_nace_con_sus_tres_codigos_y_su_nombre_en_ingles_solo_si_es_otro(string? english, int names)
    {
        var country = GeoPlace.RegisterCountry(new NewCountry("UY", "URY", "858", Named("Uruguay")) { EnglishName = english }).State;

        country.Should().Match<GeoPlaceState>(s => s.CountryId == s.Id && s.ParentId == null && s.Level == 0 && s.Path == "UY" && s.EnglishName == english);
        country.Codes.Select(c => c.Value).Should().Equal("UY", "URY", "858");
        country.Names.Should().HaveCount(names);
    }

    [Fact]
    public void Mover_un_lugar_cambia_su_ruta_y_no_su_identidad()
    {
        var place = GeoPlace.Load(Stored with { ParentId = Guid.NewGuid(), Path = "PE/25/2503/250402" });

        ErrorOf(place.Move(Province, Leaf)).Should().BeNull();

        place.State.Should().Match<GeoPlaceState>(s => s.ParentId == Province.Id && s.Path == "PE/25/2504/250402" && s.Version == 6 && s.PathSegment == "250402");
    }

    public static TheoryData<string, PlaceParent?, MoveFacts> Padres_que_no_se_admiten() => new()
    {
        { SuccessionErrors.ParentNotFound, null, Leaf },
        { PlaceErrors.Cycle, Province with { Path = "PE/25/2503/250402/X" }, Leaf },
        { SuccessionErrors.ParentLevelInvalid, Province with { CountryId = Guid.NewGuid() }, Leaf },
        { SuccessionErrors.ParentLevelInvalid, Province with { Level = 1 }, Leaf },
        { SuccessionErrors.ParentLevelInvalid, Province with { Level = null }, Leaf },
        { SuccessionErrors.CodeHierarchyMismatch, Province, Leaf with { Prefixes = new Dictionary<string, string> { ["UBIGEO-INEI"] = "2501" } } },
        { DomainErrors.Geography.PlaceHistorical, Province with { Status = PlaceStatus.Historical }, Leaf },
        { SuccessionErrors.ParentInactive, Province with { Status = PlaceStatus.Inactive }, Leaf },
        { SuccessionErrors.PendingReview, Province with { IsEnding = true }, Leaf },
        { SuccessionErrors.PendingReview, Province, Leaf with { IsInOpenSuccession = true } },
        { SuccessionErrors.HasChildren, Province, Leaf with { HasDescendants = true } },
    };

    [Theory]
    [MemberData(nameof(Padres_que_no_se_admiten))]
    public void Un_lugar_no_se_mueve_a_donde_no_cabe_ni_con_algo_dentro(string error, PlaceParent? parent, MoveFacts facts)
    {
        var place = GeoPlace.Load(Stored with { ParentId = Guid.NewGuid(), Path = "PE/25/2503/250402" });

        ErrorOf(place.Move(parent, facts)).Should().Be(error);
        place.Version.Should().Be(5);
    }

    [Fact]
    public void Solo_se_mueve_una_division_vigente_y_a_otro_padre()
    {
        ErrorOf(GeoPlace.Load(Stored).Move(Province, Leaf)).Should().Be(SuccessionErrors.ParentLevelInvalid, "ya cuelga de él");
        ErrorOf(GeoPlace.Load(Stored with { Level = null, ParentId = Guid.NewGuid() }).Move(Province, Leaf)).Should().Be(SuccessionErrors.ParentLevelInvalid);
        ErrorOf(GeoPlace.Load(Stored with { Status = PlaceStatus.Historical, ParentId = Guid.NewGuid() }).Move(Province, Leaf)).Should().Be(DomainErrors.Geography.PlaceHistorical);
        var place = Stored;
        ErrorOf(GeoPlace.Load(place).Move(Province with { Id = place.Id }, Leaf)).Should().Be(PlaceErrors.Cycle);
    }

    private static NewPlaceCode Added(string scheme, string value) => new(Guid.NewGuid(), new SuccessionCode(scheme, value)) { Source = new SourceCitation("ISO", null) };

    [Fact]
    public void Un_codigo_se_anade_en_un_esquema_en_que_el_lugar_no_tiene_ninguno_vigente()
    {
        var place = GeoPlace.Load(Stored);

        ErrorOf(place.AddCode(Added("ISO-3166-2", "PE-PUR"), new NewCodeFacts(Iso))).Should().BeNull();

        place.Version.Should().Be(6);
        place.State.Codes.Select(c => c.Value).Should().Equal("250402", "PE-PUR");
        ErrorOf(place.AddCode(Added("ISO-3166-2", "PE-PUS"), new NewCodeFacts(Iso))).Should().Be(PlaceErrors.CodeCurrentExists);
    }

    public static TheoryData<string, string, NewCodeFacts, PlaceStatus> Codigos_que_no_se_admiten() => new()
    {
        { SuccessionErrors.SchemeUnknown, "PE-PUR", new NewCodeFacts(Scheme: null), PlaceStatus.Active },
        { PlaceErrors.SchemeNotApplicable, "PE-PUR", new NewCodeFacts(Iso with { AppliesTo = [PlaceType.Country] }), PlaceStatus.Active },
        { PlaceErrors.SchemeNotApplicable, "PE-PUR", new NewCodeFacts(Iso with { CountryId = Guid.NewGuid() }), PlaceStatus.Active },
        { SuccessionErrors.CodeInvalidFormat, "PEPUR", new NewCodeFacts(Iso), PlaceStatus.Active },
        { PlaceErrors.CountryMismatch, "CL-PUR", new NewCodeFacts(Iso), PlaceStatus.Active },
        { DomainErrors.Geography.PlaceHistorical, "PE-PUR", new NewCodeFacts(Iso), PlaceStatus.Historical },
        { SuccessionErrors.CodeDuplicate, "PE-PUR", new NewCodeFacts(Iso) { IsTaken = true }, PlaceStatus.Active },
    };

#pragma warning disable S107 // El error, el código, el esquema y el estado del lugar.
    [Theory]
    [MemberData(nameof(Codigos_que_no_se_admiten))]
    public void Un_codigo_de_otro_lugar_o_de_otro_esquema_no_se_anade(string error, string value, NewCodeFacts facts, PlaceStatus status) =>
#pragma warning restore S107
        ErrorOf(GeoPlace.Load(Stored with { Status = status }).AddCode(Added("ISO-3166-2", value), facts)).Should().Be(error);
}
