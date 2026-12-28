namespace Mdm.Domain.Test.Geography;

using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Kernel;

/// <summary>Los nombres de un lugar: corregir el oficial, añadir y vencer otros, sin borrar ninguno.</summary>
public sealed class PlaceNamesTest
{
    private static readonly DateOnly Today = new(2026, 12, 26);
    private static readonly PlaceNameEntry Official = new(Guid.NewGuid(), "Miraflorez", "es", PlaceNameKind.Official) { IsPreferred = true, SourceCode = "INEI" };

    private static PlaceNames Place(PlaceType? type = null, PlaceStatus? status = null, params PlaceNameEntry[] more) =>
        PlaceNames.Load(new PlaceNamesState(Guid.NewGuid(), type ?? PlaceType.AdministrativeDivision, status ?? PlaceStatus.Active, 3) { OfficialName = "Miraflorez", Names = [Official, .. more] });

    private static PlaceNameEntry Other(string name, PlaceNameKind? kind = null) => new(Guid.NewGuid(), name, "es", kind ?? PlaceNameKind.Alternative) { SourceCode = PlaceNames.OwnSource };

    [Fact]
    public void Corregir_deja_el_anterior_como_historico_hasta_ayer()
    {
        var place = Place();

        place.Correct("es", " Miraflores ", Today).IsSuccess.Should().BeTrue();

        place.State.OfficialName.Should().Be("Miraflores");
        (place.Version, place.PersistedVersion).Should().Be((4, 3));
        place.State.Names.Should().HaveCount(2);
        place.State.Names.Should().ContainSingle(n => n.Id == Official.Id && n.Kind == PlaceNameKind.Historical && n.ValidTo == Today.AddDays(-1) && !n.IsPreferred);
        place.State.Names.Should().ContainSingle(n => n.Name == "Miraflores" && n.Kind == PlaceNameKind.Official && n.ValidFrom == Today && n.SourceCode == "ORG" && n.IsOpen);
    }

    [Fact]
    public void Repetir_el_nombre_no_cambia_nada_y_corregir_lo_de_hoy_no_deja_rastro()
    {
        var place = Place();
        place.Correct("es", "Miraflorez", Today).IsSuccess.Should().BeTrue();
        place.Version.Should().Be(3);

        place.Correct("es", "Miraflore", Today);
        place.Correct("es", "Miraflores", Today).IsSuccess.Should().BeTrue();

        place.State.Names.Select(n => n.Name).Should().BeEquivalentTo("Miraflorez", "Miraflores");
    }

    [Fact]
    public void Solo_se_corrige_un_nombre_oficial_que_existe_de_una_division_o_localidad_que_exista()
    {
        Place().Correct("qu", "Miraflores", Today).Error.Should().Be(PlaceNameErrors.OfficialNotInLanguage);
        Place(PlaceType.Country).Correct("es", "Perú", Today).Error.Should().Be(PlaceNameErrors.PlaceTypeNotSupported);
        Place(PlaceType.TradeLocation).Correct("es", "Callao", Today).Error.Should().Be(PlaceNameErrors.PlaceTypeNotSupported);
        Place(status: PlaceStatus.Historical).Correct("es", "Miraflores", Today).Error.Should().Be(DomainErrors.Geography.PlaceHistorical);
    }

    [Fact]
    public void Corregir_el_oficial_de_otra_lengua_no_cambia_el_principal()
    {
        var quechua = new PlaceNameEntry(Guid.NewGuid(), "Mirafluris", "qu", PlaceNameKind.Official) { SourceCode = "INEI" };
        var place = Place(more: quechua);

        place.Correct("qu", "Miraphluris", Today).IsSuccess.Should().BeTrue();

        place.State.OfficialName.Should().Be("Miraflorez");
    }

    [Fact]
    public void La_ley_cambia_el_nombre_desde_su_fecha()
    {
        var place = Place();

        place.Rename("San Miguel", new DateOnly(2027, 1, 1)).IsSuccess.Should().BeTrue();

        place.State.OfficialName.Should().Be("San Miguel");
        place.State.Names.Single(n => n.Id == Official.Id).ValidTo.Should().Be(new DateOnly(2026, 12, 31));
        Place(status: PlaceStatus.Historical).Rename("X", Today).Error.Should().Be(DomainErrors.Geography.PlaceHistorical);
    }

    [Fact]
    public void Se_anaden_otros_nombres_sin_repetir_y_con_un_solo_preferido_por_idioma()
    {
        var first = Other("Miraflores de Lima") with { IsPreferred = true };
        var place = Place(more: first);

        place.Add(Other("MIRAFLORES DE LIMA")).Error.Should().Be(PlaceNameErrors.Duplicate);
        place.Add(Other("Miraflores Centro") with { IsPreferred = true }).IsSuccess.Should().BeTrue();

        place.State.Names.Where(n => n.IsPreferred).Select(n => n.Name).Should().BeEquivalentTo("Miraflorez", "Miraflores Centro");
        Place(status: PlaceStatus.Historical).Add(Other("X")).Error.Should().Be(DomainErrors.Geography.PlaceHistorical);
    }

    [Fact]
    public void Se_vence_cualquiera_menos_el_oficial_y_una_sola_vez()
    {
        var other = Other("Miraflores de Lima") with { ValidFrom = Today };
        var place = Place(more: other);

        place.Expire(Official.Id, Today).Error.Should().Be(PlaceNameErrors.OfficialNotExpirable);
        place.Expire(Guid.NewGuid(), Today).Error.Should().Be(PlaceNameErrors.NotFound);
        place.Expire(other.Id, Today.AddDays(-1)).Error.Should().Be(PlaceNameErrors.ValidToInvalid);
        place.Expire(other.Id, Today).IsSuccess.Should().BeTrue();
        place.Expire(other.Id, Today).Error.Should().Be(PlaceNameErrors.AlreadyExpired);
        Place(status: PlaceStatus.Historical, more: other).Expire(other.Id, Today).Error.Should().Be(DomainErrors.Geography.PlaceHistorical);
    }

    [Theory]
    [InlineData("es", true)]
    [InlineData("es-PE", true)]
    [InlineData("ES", false)]
    [InlineData("español", false)]
    [InlineData(null, false)]
    public void El_idioma_tiene_la_forma_de_BCP_47(string? code, bool isValid) => (PlaceNames.CheckLanguage(code) is null).Should().Be(isValid);

    [Fact]
    public void Un_nombre_vacio_o_larguisimo_no_vale_y_el_oficial_no_se_anade()
    {
        PlaceNames.CheckName("  ").Should().Be(PlaceNameErrors.NameInvalid);
        PlaceNames.CheckName(new string('a', 201)).Should().Be(PlaceNameErrors.NameInvalid);
        PlaceNames.CheckName("Ñuñoa").Should().BeNull();
        PlaceNames.AddableKind("Official").Should().BeNull();
        PlaceNames.AddableKind("Historical").Should().BeNull();
        PlaceNames.AddableKind("Short").Should().Be(PlaceNameKind.Short);
    }
}
