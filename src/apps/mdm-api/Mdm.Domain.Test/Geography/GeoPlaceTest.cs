using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;

namespace Mdm.Domain.Test.Geography;

/// <summary>D-117: qué puerto se admite a mano, qué se le puede corregir y cuándo se desactiva un lugar.</summary>
public sealed class GeoPlaceTest
{
    private static readonly SourceCitation Unece = new("UNECE", "2026-1");
    private static readonly Guid Country = Guid.NewGuid();
    private static readonly PlaceParent Peru = new(Country, PlaceType.Country, PlaceStatus.Active, "PE") { CountryId = Country, Level = 0 };
    private static readonly PlaceUse Free = new(false, false);

    private static TradeData Trade(params TradeFunction[] functions) => new(functions, UneceStatus.Ai) { StatusDate = new DateOnly(2025, 1, 1) };

    private static NewPort Paita => new("PEPAI", "Paita", Trade(TradeFunction.Seaport))
    {
        PlainName = "Paita",
        Point = new PlacePoint(-5.08m, -81.11m, GeoPrecision.Locality, Unece),
        Source = Unece,
    };

    private static string? ErrorOf<T>(Result<T> result) => result.IsFailure ? result.Error : null;

    private static string? ErrorOf(Result result) => result.IsFailure ? result.Error : null;

    private static GeoPlace In(PlaceStatus status) => GeoPlace.Load(GeoPlace.RegisterPort(Paita, Peru).Value.State with { Status = status, Version = 4 });

    [Fact]
    public void Un_puerto_nace_activo_bajo_su_padre_y_con_los_nombres_que_una_importacion_sabe_corregir()
    {
        var region = new PlaceParent(Guid.NewGuid(), PlaceType.AdministrativeDivision, PlaceStatus.Active, "PE/20") { CountryId = Country, Level = 1 };

        var port = GeoPlace.RegisterPort(Paita, region).Value;

        port.State.Should().Match<GeoPlaceState>(s => s.Status == PlaceStatus.Active && s.Version == 1 && s.Path == "PE/20/PEPAI" && s.PathSegment == "PEPAI"
            && s.ParentId == region.Id && s.CountryId == Country && s.Level == null && s.ValidFrom == null);
        port.State.Codes.Should().ContainSingle(c => c.SchemeCode == "UN-LOCODE" && c.Value == "PEPAI" && c.IsOpen && c.ValidFrom == null);
        port.State.Names.Should().HaveCount(2).And.OnlyContain(n => n.LanguageCode == GeoPlace.UndeterminedLanguage && n.SourceCode == "UNECE");
        port.State.Names.Should().ContainSingle(n => n.Kind == PlaceNameKind.Official && n.IsPreferred);
    }

    public static TheoryData<string, NewPort, PlaceParent?> Puertos_que_no_se_admiten() => new()
    {
        { PlaceErrors.FunctionsInvalid, Paita with { Trade = Trade() }, Peru },
        { PlaceErrors.FunctionsInvalid, Paita with { Trade = Trade(TradeFunction.Seaport, TradeFunction.Seaport) }, Peru },
        { PlaceErrors.IataInvalid, Paita with { Trade = Trade(TradeFunction.Airport) with { IataCode = "li" } }, Peru },
        { SuccessionErrors.CodeInvalidFormat, Paita with { UnLocode = "PEPA1" }, Peru },
        { SuccessionErrors.ParentNotFound, Paita, null },
        { SuccessionErrors.ParentLevelInvalid, Paita, Peru with { Type = PlaceType.TradeLocation, Path = "PE/PECLL" } },
        { SuccessionErrors.ParentLevelInvalid, Paita, Peru with { Type = PlaceType.Locality } },
        { PlaceErrors.CountryMismatch, Paita, Peru with { Path = "CL/13" } },
        { PlaceErrors.FunctionDeprecated, Paita with { Trade = Trade(TradeFunction.BorderCrossing) }, Peru },
        { DomainErrors.Geography.PlaceHistorical, Paita, Peru with { Status = PlaceStatus.Historical } },
        { SuccessionErrors.ParentInactive, Paita, Peru with { Status = PlaceStatus.Inactive } },
        { SuccessionErrors.PendingReview, Paita, Peru with { IsEnding = true } },
    };

    [Theory]
    [MemberData(nameof(Puertos_que_no_se_admiten))]
    public void Un_puerto_mal_escrito_o_mal_colgado_no_se_registra(string error, NewPort port, PlaceParent? parent) =>
        ErrorOf(GeoPlace.RegisterPort(port, parent)).Should().Be(error);

    [Fact]
    public void Corregir_un_puerto_conserva_la_fecha_que_no_se_da_y_repetir_lo_mismo_no_cambia_nada()
    {
        var port = In(PlaceStatus.Active);

        port.ChangeTrade(Trade(TradeFunction.Seaport) with { StatusDate = null }).IsSuccess.Should().BeTrue();
        port.Version.Should().Be(port.PersistedVersion);
        port.ChangeTrade(new TradeData([TradeFunction.Road, TradeFunction.Seaport], UneceStatus.Rl)).IsSuccess.Should().BeTrue();

        port.State.Should().Match<GeoPlaceState>(s => s.Version == 5 && s.Trade!.Status! == UneceStatus.Rl && s.Trade.StatusDate == new DateOnly(2025, 1, 1) && s.Trade.Functions.Count == 2);
    }

    [Fact]
    public void Solo_se_corrigen_los_atributos_de_un_puerto_que_existe()
    {
        var division = GeoPlace.Load(In(PlaceStatus.Active).State with { Type = PlaceType.AdministrativeDivision, Trade = null });

        ErrorOf(division.ChangeTrade(Trade(TradeFunction.Seaport))).Should().Be(DomainErrors.Geography.NotTradeLocation);
        ErrorOf(In(PlaceStatus.Historical).ChangeTrade(Trade(TradeFunction.Road))).Should().Be(DomainErrors.Geography.PlaceHistorical);
        ErrorOf(In(PlaceStatus.Active).ChangeTrade(Trade(TradeFunction.BorderCrossing))).Should().Be(PlaceErrors.FunctionDeprecated);
        ErrorOf(In(PlaceStatus.Active).ChangeTrade(Trade())).Should().Be(PlaceErrors.FunctionsInvalid);
    }

    [Theory]
    [InlineData("Active", null, PlaceErrors.AlreadyActive)]
    [InlineData("Inactive", PlaceErrors.AlreadyInactive, null)]
    [InlineData("Historical", DomainErrors.Geography.PlaceHistorical, DomainErrors.Geography.PlaceHistorical)]
    public void Un_lugar_solo_cambia_de_estado_como_dice_su_tabla(string from, string? deactivate, string? reactivate)
    {
        var status = GeographyLiterals.Find<PlaceStatus>(from)!;

        ErrorOf(In(status).Deactivate(Free)).Should().Be(deactivate);
        ErrorOf(In(status).Reactivate(Peru)).Should().Be(reactivate);
    }

    [Fact]
    public void Ningun_lugar_activo_queda_bajo_uno_desactivado()
    {
        ErrorOf(In(PlaceStatus.Active).Deactivate(new PlaceUse(HasActiveChildren: true, IsInOpenSuccession: false))).Should().Be(SuccessionErrors.HasChildren);
        ErrorOf(In(PlaceStatus.Active).Deactivate(new PlaceUse(HasActiveChildren: false, IsInOpenSuccession: true))).Should().Be(SuccessionErrors.PendingReview);
        ErrorOf(In(PlaceStatus.Inactive).Reactivate(Peru with { Status = PlaceStatus.Inactive })).Should().Be(SuccessionErrors.ParentInactive);
        ErrorOf(In(PlaceStatus.Inactive).Reactivate(null)).Should().BeNull("el país no cuelga de nada");
    }
}
