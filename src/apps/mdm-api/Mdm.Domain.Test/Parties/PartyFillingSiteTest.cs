using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Parties;

/// <summary>Los lugares y las zonas de llenado de una sede (F-03 a F-11, D-118). «Hoy» es el 15 de junio de 2026.</summary>
public sealed class PartyFillingSiteTest
{
    private static readonly PartyOperation Operation = PartyMother.Operation();
    private static readonly FillingSiteData Plant = new("PACKING_PLANT", "Planta", new Validity(PartyMother.Today, null));

    private readonly Party _party = PartyMother.Registered(PartyMother.Role());
    private readonly Guid _establishment;

    public PartyFillingSiteTest() => _establishment = _party.OpenEstablishment(Code.Create("S1"), PartyMother.Site(), Operation).Value;

    private static PartyOperation Located(SiteLocation? location) => PartyMother.Operation(new PartyFacts { Location = location });

    private Result<Guid> Open(FillingSiteData data, string code = "P1", PartyOperation? operation = null) =>
        _party.OpenFillingSite(new NewFillingSite(_establishment, Code.Create(code), data), operation ?? Operation);

    private FillingSite Opened(FillingSiteData? data = null)
    {
        var id = Open(data ?? Plant);
        id.IsSuccess.Should().BeTrue();
        return _party.FindFillingSite(id.Value)!;
    }

    private Guid Zone(Guid site, string code, int? capacity = null) =>
        _party.AddFillingZone(site, (FillingZoneCode.Create(code), new FillingZoneData("Andén " + code) { MaxSimultaneousContainers = capacity }), Operation).Value;

    private FillingSite Current(Guid id) => _party.FindFillingSite(id)!;

    [Fact]
    public void Se_abre_activo_en_su_sede_y_sube_la_version_del_socio()
    {
        var version = _party.Version;

        var site = Opened(Plant with { Point = new FillingPoint(-12.05m, -77.1m, 200) });

        site.Should().Match<FillingSite>(s => s.EstablishmentId == _establishment && s.Code == "P1" && s.Status == FillingSiteStatus.Active && s.Audit.CreatedBy == "ana");
        site.IsCurrent(PartyMother.Today).Should().BeTrue();
        site.IsCurrent(PartyMother.Today.AddDays(-1)).Should().BeFalse();
        _party.Version.Should().Be(version + 1);
    }

    [Theory]
    [InlineData(-90.1, 0.0, null, PartyFillingSiteErrors.Validation.LocationInvalid)]
    [InlineData(0.0, 180.5, null, PartyFillingSiteErrors.Validation.LocationInvalid)]
    [InlineData(0.1234567, 0.0, null, PartyFillingSiteErrors.Validation.LocationInvalid)]
    [InlineData(0.0, 0.0, 9, PartyFillingSiteErrors.Validation.LocationInvalid)]
    [InlineData(0.0, 0.0, 5001, PartyFillingSiteErrors.Validation.LocationInvalid)]
    [InlineData(0.0, null, null, PartyFillingSiteErrors.Validation.LocationIncomplete)]
#pragma warning disable S107 // Los dos ejes, el radio y el error.
    public void El_punto_va_completo_y_en_rango(double latitude, double? longitude, int? radius, string error) =>
#pragma warning restore S107
        Open(Plant with { Point = new FillingPoint((decimal)latitude, (decimal?)longitude, radius) }).Error.Should().Be(error);

    [Fact]
    public void Los_textos_y_la_capacidad_caben()
    {
        Open(Plant with { MaxSimultaneousContainers = 0 }).Error.Should().Be(PartyFillingSiteErrors.Validation.CapacityOutOfRange);
        Open(Plant with { MaxSimultaneousContainers = 100 }).Error.Should().Be(PartyFillingSiteErrors.Validation.CapacityOutOfRange);
        Open(Plant with { AccessReference = new string('x', 301) }).Error.Should().Be(PartyFillingSiteErrors.Validation.AccessReferenceTooLong);
        Open(Plant with { ScheduleNotes = new string('x', 501) }).Error.Should().Be(PartyFillingSiteErrors.Validation.ScheduleNotesTooLong);
        Open(Plant with { Observations = new string('x', 1001) }).Error.Should().Be(PartyBusinessUnitErrors.Validation.ObservationsTooLong);
        Open(Plant with { KindCode = "NONE" }).Error.Should().Be(PartyFillingSiteErrors.KindNotSupported);
    }

    [Fact]
    public void El_codigo_de_un_lugar_cerrado_sigue_ocupado()
    {
        _party.CloseFillingSite(Opened().Id, Operation).IsSuccess.Should().BeTrue();

        Open(Plant).Error.Should().Be(PartyFillingSiteErrors.CodeNotUnique);
    }

    [Fact]
    public void Exige_el_socio_activo_y_la_sede_abierta()
    {
        _party.OpenFillingSite(new NewFillingSite(Guid.NewGuid(), Code.Create("X"), Plant), Operation).Error.Should().Be(PartyErrors.NotFound);
        _party.CloseEstablishment(_establishment, Operation).IsSuccess.Should().BeTrue();
        Open(Plant).Error.Should().Be(PartyFillingSiteErrors.EstablishmentClosed);

        _party.Suspend(Operation).IsSuccess.Should().BeTrue();
        Open(Plant).Error.Should().Be(PartyErrors.NotActive);
    }

    /// <summary>G-801: sin catálogo no hay IMO que admitir.</summary>
    [Theory]
    [InlineData(true, PartyFillingSiteErrors.DangerousGoodsUnknown)]
    [InlineData(false, PartyFillingSiteErrors.DangerousGoodsNotAccepted)]
    public void Ningun_IMO_se_puede_precisar(bool accepts, string error)
    {
        var data = Plant with { AcceptsDangerousGoods = accepts };
        _party.OpenFillingSite(new NewFillingSite(_establishment, Code.Create("P1"), data) { DangerousGoodsCodes = ["3"] }, Operation).Error.Should().Be(error);
        Opened(data).Data.AcceptsDangerousGoods.Should().Be(accepts);
    }

    [Fact]
    public void La_ubicacion_admite_usos_nuevos_y_quien_ya_la_usa_la_conserva()
    {
        var here = Guid.NewGuid();
        Open(Plant with { LocationId = here }, operation: Located(null)).Error.Should().Be(PartyFillingSiteErrors.LocationNotFound);
        Open(Plant with { LocationId = here }, operation: Located(new SiteLocation(false, true))).Error.Should().Be(PartyFillingSiteErrors.LocationNotUsable);
        var id = Open(Plant with { LocationId = here }, operation: Located(new SiteLocation(true, false))).Value;

        // Hoy inactiva: renombrar el lugar sin nombrarla, o nombrándola, no la pierde.
        var off = Located(new SiteLocation(false, false));
        _party.ChangeFillingSite(id, new FillingSiteChange(Plant with { Name = "Otra" }) { KeepsLocation = true }, off).IsSuccess.Should().BeTrue();
        _party.ChangeFillingSite(id, new FillingSiteChange(Plant with { LocationId = here }), off).IsSuccess.Should().BeTrue();
        Current(id).Data.LocationId.Should().Be(here);

        _party.ChangeFillingSite(id, new FillingSiteChange(Plant), Operation).IsSuccess.Should().BeTrue();
        Current(id).Data.LocationId.Should().BeNull();
    }

    [Fact]
    public void Ninguna_zona_activa_supera_la_capacidad_de_su_lugar()
    {
        var site = Opened(Plant with { MaxSimultaneousContainers = 5 });
        _party.AddFillingZone(site.Id, (FillingZoneCode.Create("Z"), new FillingZoneData("Z") { MaxSimultaneousContainers = 6 }), Operation).Error.Should().Be(PartyFillingSiteErrors.CapacityExceedsSite);
        var zone = (site.Id, Zone(site.Id, "A", 5));
        var smaller = new FillingSiteChange(Plant with { MaxSimultaneousContainers = 4 });
        _party.ChangeFillingSite(site.Id, smaller, Operation).Error.Should().Be(PartyFillingSiteErrors.CapacityExceedsSite);

        // Desactivada no cuenta, y por eso al volver se comprueba otra vez.
        _party.DeactivateFillingZone(zone, Operation).IsSuccess.Should().BeTrue();
        _party.ChangeFillingSite(site.Id, smaller, Operation).IsSuccess.Should().BeTrue();
        _party.ReactivateFillingZone(zone, Operation).Error.Should().Be(PartyFillingSiteErrors.CapacityExceedsSite);
        _party.ChangeFillingZone(zone, new FillingZoneData("Menor") { MaxSimultaneousContainers = 4 }, Operation).IsSuccess.Should().BeTrue();
        _party.ReactivateFillingZone(zone, Operation).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Las_zonas_no_repiten_codigo_y_cambian_solo_de_un_estado_a_otro()
    {
        var site = Opened();
        var zone = (site.Id, Zone(site.Id, "a 1"));
        Current(site.Id).Zones.Single().Code.Should().Be("A_1");
        _party.AddFillingZone(site.Id, (FillingZoneCode.Create("A_1"), new FillingZoneData("X")), Operation).Error.Should().Be(PartyFillingSiteErrors.ZoneCodeNotUnique);
        _party.AddFillingZone(site.Id, (FillingZoneCode.Create(new string('Z', 51)), new FillingZoneData("X")), Operation).Error.Should().Be(DomainErrors.Validation.CodeTooLong);

        _party.ReactivateFillingZone(zone, Operation).Error.Should().Be(PartyFillingSiteErrors.ZoneAlreadyActive);
        _party.DeactivateFillingZone(zone, Operation).IsSuccess.Should().BeTrue();
        _party.DeactivateFillingZone(zone, Operation).Error.Should().Be(PartyFillingSiteErrors.ZoneAlreadyInactive);
        _party.DeactivateFillingZone((site.Id, Guid.NewGuid()), Operation).Error.Should().Be(PartyErrors.NotFound);
    }

    [Fact]
    public void Desactivar_y_reactivar_un_lugar()
    {
        var id = Opened().Id;

        _party.ReactivateFillingSite(id, Operation).Error.Should().Be(PartyFillingSiteErrors.AlreadyActive);
        _party.DeactivateFillingSite(id, Operation).IsSuccess.Should().BeTrue();
        _party.DeactivateFillingSite(id, Operation).Error.Should().Be(PartyFillingSiteErrors.AlreadyInactive);
        Current(id).IsCurrent(PartyMother.Today).Should().BeFalse();
        _party.Suspend(Operation).IsSuccess.Should().BeTrue();
        _party.ReactivateFillingSite(id, Operation).Error.Should().Be(PartyErrors.NotActive);
        _party.Activate(Operation).IsSuccess.Should().BeTrue();
        _party.ReactivateFillingSite(id, Operation).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Cerrar_es_definitivo_y_desactiva_sus_zonas()
    {
        var site = Opened();
        var zone = (site.Id, Zone(site.Id, "A"));

        _party.CloseFillingSite(site.Id, Operation).IsSuccess.Should().BeTrue();

        Current(site.Id).Should().Match<FillingSite>(s => s.Status == FillingSiteStatus.Closed && s.Closure!.By == "ana" && s.Zones.All(z => z.Status == FillingZoneStatus.Inactive));
        foreach (var write in new[]
        {
            _party.CloseFillingSite(site.Id, Operation), _party.DeactivateFillingSite(site.Id, Operation), _party.ReactivateFillingSite(site.Id, Operation),
            _party.ChangeFillingSite(site.Id, new FillingSiteChange(Plant), Operation), _party.ReactivateFillingZone(zone, Operation),
            _party.ChangeFillingZone(zone, new FillingZoneData("X"), Operation),
        })
        {
            write.Error.Should().Be(PartyFillingSiteErrors.Closed);
        }
    }

    [Fact]
    public void Cerrar_la_sede_cierra_sus_lugares_y_no_los_de_otra()
    {
        var mine = Opened();
        Zone(mine.Id, "A");
        var other = _party.OpenEstablishment(Code.Create("S2"), PartyMother.Site(), Operation).Value;
        var kept = _party.OpenFillingSite(new NewFillingSite(other, Code.Create("P2"), Plant), Operation).Value;

        _party.CloseEstablishment(_establishment, Operation).IsSuccess.Should().BeTrue();

        Current(mine.Id).Status.Should().Be(FillingSiteStatus.Closed);
        Current(mine.Id).Zones.Single().Status.Should().Be(FillingZoneStatus.Inactive);
        Current(kept).Status.Should().Be(FillingSiteStatus.Active);
    }
}
