using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Events;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

namespace Mdm.Domain.Test.Geography;

public sealed class CountryRegionTest
{
    private static readonly ActorId Rosa = ActorId.Create("rosa.medina");
    private static readonly CountryId Chile = CountryId.Load(Guid.Parse("c1c1c1c1-0000-4000-8000-000000000001"));
    private static readonly RegionalSettings Settings = RegionalSettings.Create(RegionalSettingsTest.Chile).Value;

    [Fact]
    public void Declarar_nace_con_version_1_autor_y_evento()
    {
        var region = CountryRegion.Declare(Chile, Settings, Rosa).Value;

        region.Version.Should().Be(1);
        region.PersistedVersion.Should().Be(0);
        region.Audit.GetValue().CreatedBy.Should().Be("rosa.medina");
        region.Audit.GetValue().UpdatedAt.Should().BeNull();
        region.DomainEvents.GetUncommittedChanges().OfType<CountryRegionChangedEvent>().Should().ContainSingle()
            .Which.Version.Should().Be(1);
    }

    [Fact]
    public void Cambiar_reemplaza_los_valores_y_sube_la_version_desde_la_leida()
    {
        var region = CountryRegion.Load(Snapshot(version: 4));

        var changed = region.Change(RegionalSettings.Create(RegionalSettingsTest.Chile with { CurrencyCodes = ["USD"] }).Value, Rosa);

        changed.IsSuccess.Should().BeTrue();
        region.Settings.CurrencyCodes.Should().Equal("USD");
        region.Version.Should().Be(5);
        region.PersistedVersion.Should().Be(4);
        region.Audit.GetValue().UpdatedBy.Should().Be("rosa.medina");
    }

    [Fact]
    public void Sin_actor_no_se_declara_ni_se_cambia()
    {
        var nobody = ActorId.Create(" ");
        var region = CountryRegion.Load(Snapshot(version: 1));

        CountryRegion.Declare(Chile, Settings, nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
        region.Change(Settings, nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
        region.Version.Should().Be(1);
    }

    [Fact]
    public void Un_pais_sin_identidad_no_declara_nada() =>
        CountryRegion.Declare(CountryId.Load(Guid.Empty), Settings, Rosa).Error.Should().Be(DomainErrors.Validation.IdRequired);

    [Fact]
    public void Unos_valores_persistidos_que_ya_no_son_validos_no_se_sirven_a_medias()
    {
        var broken = Snapshot(version: 1) with { Settings = RegionalSettingsTest.Chile with { TimeZones = ["America/Atlantida"] } };

        var act = () => CountryRegion.Load(broken);

        act.Should().Throw<InvalidOperationException>().WithMessage("*validation.unknown_time_zone*");
    }

    private static CountryRegionSnapshot Snapshot(long version) => new(
        Chile.GetValue(),
        RegionalSettingsTest.Chile,
        new() { CreatedBy = "carga-inicial", CreatedAt = new DateTime(2026, 12, 23, 0, 0, 0, DateTimeKind.Utc), TimeSpan = string.Empty },
        version);
}
