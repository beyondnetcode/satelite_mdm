using FluentAssertions;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Parties;

/// <summary>Una sede usa una ubicación o guarda su propia dirección (ADR-MDM-003 D4).</summary>
public sealed class PartySiteLocationTest
{
    private static readonly Guid Warehouse = Guid.NewGuid();
    private static readonly EstablishmentData Located = new("BRANCH", "Sede", null) { LocationId = Warehouse };

    private static PartyOperation With(SiteLocation? location) => PartyMother.Operation(new PartyFacts { Location = location });

    private static readonly PartyOperation Usable = With(new SiteLocation(IsUsable: true, HasAddress: true));

    [Fact]
    public void Una_sede_nueva_exige_una_ubicacion_que_exista_admita_usos_y_tenga_direccion()
    {
        var party = PartyMother.Registered();
        string? Open(PartyOperation operation, EstablishmentData? data = null) =>
            party.OpenEstablishment(Code.Create("S1"), data ?? Located, operation) is { IsFailure: true } r ? r.Error : null;

        Open(With(null)).Should().Be(PartyErrors.EstablishmentLocationNotFound);
        Open(With(new SiteLocation(IsUsable: false, HasAddress: true))).Should().Be(PartyErrors.EstablishmentLocationNotUsable);
        Open(With(new SiteLocation(IsUsable: true, HasAddress: false))).Should().Be(PartyErrors.EstablishmentLocationWithoutAddress);
        Open(Usable, Located with { Address = new PostalAddress("Av. Uno", "PE") }).Should().Be(PartyErrors.Validation.AddressOrLocation);
        Open(Usable, Located with { LocationId = null }).Should().Be(PartyErrors.Validation.AddressOrLocation);
        Open(Usable).Should().BeNull();
        party.Establishments.Single().Data.LocationId.Should().Be(Warehouse);
    }

    [Fact]
    public void La_que_ya_la_usaba_la_conserva_aunque_se_desactive_y_no_vuelve_a_una_direccion_propia()
    {
        var party = PartyMother.Registered();
        var id = party.OpenEstablishment(Code.Create("S1"), Located, Usable).Value;
        var inactive = With(new SiteLocation(IsUsable: false, HasAddress: true));

        party.ChangeEstablishment(id, Located with { Name = "Otra" }, inactive).IsSuccess.Should().BeTrue();
        party.ChangeEstablishment(id, PartyMother.Site(), PartyMother.Operation()).Error.Should().Be(PartyErrors.EstablishmentLocationRequired);
        party.ChangeEstablishment(id, Located with { LocationId = Guid.NewGuid() }, inactive).Error.Should().Be(PartyErrors.EstablishmentLocationNotUsable);
    }

    [Fact]
    public void Una_sede_con_direccion_propia_puede_pasar_a_una_ubicacion()
    {
        var party = PartyMother.Registered();
        var id = party.OpenEstablishment(Code.Create("S1"), PartyMother.Site(), PartyMother.Operation()).Value;

        party.ChangeEstablishment(id, Located, Usable).IsSuccess.Should().BeTrue();

        party.Establishments.Single().Data.Address.Should().BeNull();
    }
}
