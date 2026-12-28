namespace Mdm.Domain.Test.Geography;

using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Kernel;

/// <summary>Zonas postales: la forma la dice cada país y sus lugares son del mismo país.</summary>
public sealed class PostalZoneTest
{
    private static readonly DateOnly Start = new(2026, 1, 1);
    private static readonly PostalPolicy Five = new(true, "^[0-9]{5}$");
    private static readonly PostalPlace Lima = new(Guid.NewGuid(), "PE", PlaceStatus.Active);
    private static readonly PostalPlace Gone = new(Guid.NewGuid(), "PE", PlaceStatus.Historical);
    private static readonly PostalPlace Santiago = new(Guid.NewGuid(), "CL", PlaceStatus.Active);

    private static PostalZoneState Draft(string code = "15074", params Guid[] places) => new(Guid.NewGuid(), "PE", code, 0) { ValidFrom = Start, SourceCode = "ORG", PlaceIds = places };

    [Fact]
    public void Se_registra_con_la_forma_de_su_pais()
    {
        PostalZone.Register(Draft(places: Lima.Id), Five, [Lima]).Value.State.Version.Should().Be(1);
        PostalZone.Register(Draft("ABC"), new PostalPolicy(true, null), []).IsSuccess.Should().BeTrue("el país no dice qué forma tienen");

        PostalZone.Register(Draft("1507"), Five, []).Error.Should().Be(PostalZoneErrors.InvalidFormat);
        PostalZone.Register(Draft(), null, []).Error.Should().Be(PostalZoneErrors.NotUsedByCountry);
        PostalZone.Register(Draft(), new PostalPolicy(false, null), []).Error.Should().Be(PostalZoneErrors.NotUsedByCountry);
    }

    [Fact]
    public void Sus_lugares_existen_son_del_mismo_pais_y_no_son_historicos()
    {
        PostalZone.Register(Draft(places: Guid.NewGuid()), Five, []).Error.Should().Be(PostalZoneErrors.PlaceUnknown);
        PostalZone.Register(Draft(places: Santiago.Id), Five, [Santiago]).Error.Should().Be(PostalZoneErrors.PlaceCountryMismatch);
        PostalZone.Register(Draft(places: Gone.Id), Five, [Gone]).Error.Should().Be(DomainErrors.Geography.PlaceHistorical);
    }

    [Fact]
    public void Uno_que_ya_estaba_y_dejo_de_existir_puede_quedarse()
    {
        var zone = PostalZone.Load(Draft(places: Gone.Id) with { Version = 4 });

        zone.ReplacePlaces([Gone.Id, Lima.Id], [Gone, Lima]).IsSuccess.Should().BeTrue();

        (zone.State.Version, zone.PersistedVersion).Should().Be((5, 4));
        zone.ReplacePlaces([Santiago.Id], [Santiago]).Error.Should().Be(PostalZoneErrors.PlaceCountryMismatch);
    }

    [Fact]
    public void Se_vence_una_vez_y_despues_no_cambia()
    {
        var zone = PostalZone.Load(Draft() with { Version = 1 });

        zone.Expire(Start.AddDays(-1)).Error.Should().Be(PostalZoneErrors.ValidToInvalid);
        zone.Expire(Start).IsSuccess.Should().BeTrue();
        zone.Expire(Start).Error.Should().Be(PostalZoneErrors.AlreadyExpired);
        zone.ReplacePlaces([], []).Error.Should().Be(PostalZoneErrors.AlreadyExpired);
    }

    [Fact]
    public void El_codigo_se_normaliza_y_los_lugares_no_se_repiten()
    {
        PostalZone.NormalizeCode(" sw1a 1aa ").Should().Be("SW1A 1AA");
        PostalZone.NormalizeCode(" ").Should().BeNull();
        PostalZone.NormalizeCode(new string('1', 21)).Should().BeNull();
        PostalZone.AreValid(null).Should().BeFalse();
        PostalZone.AreValid([Lima.Id, Lima.Id]).Should().BeFalse();
        PostalZone.AreValid([]).Should().BeTrue();
    }
}
