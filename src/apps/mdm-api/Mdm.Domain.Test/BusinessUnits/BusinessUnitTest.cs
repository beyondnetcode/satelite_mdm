using FluentAssertions;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

namespace Mdm.Domain.Test.BusinessUnits;

public sealed class BusinessUnitTest
{
    private static readonly ActorId Ana = ActorId.Create("ana");

    private static BusinessUnitData Data(string? name = "Transportes", string? description = null) => new(Name.Create(name), UnitDescription.Create(description));

    private static BusinessUnit Registered() => BusinessUnit.Register(BusinessUnitCode.Create("transport"), Data(description: " Flota "), Ana).Value;

    [Fact]
    public void Nace_activa_con_el_codigo_normalizado()
    {
        var unit = Registered();

        (unit.Code.GetValue(), unit.Status, unit.Version, unit.Data.Description.OrNull()).Should().Be(("TRANSPORT", BusinessUnitStatus.Active, 1L, "Flota"));
    }

    [Theory]
    [InlineData("1A", BusinessUnitErrors.CodeInvalid)]
    [InlineData("A", BusinessUnitErrors.CodeInvalid)]
    public void Un_codigo_con_otra_forma_no_se_admite(string code, string error) =>
        BusinessUnit.Register(BusinessUnitCode.Create(code), Data(), Ana).Error.Should().Be(error);

    [Fact]
    public void Cambia_tambien_desactivada_y_cada_cambio_sube_la_version()
    {
        var unit = Registered();

        unit.Deactivate(Ana).IsSuccess.Should().BeTrue();
        unit.Deactivate(Ana).Error.Should().Be(BusinessUnitErrors.AlreadyInactive);
        unit.Change(Data("Transporte terrestre"), Ana).IsSuccess.Should().BeTrue();
        unit.Activate(Ana).IsSuccess.Should().BeTrue();
        unit.Activate(Ana).Error.Should().Be(BusinessUnitErrors.AlreadyActive);

        (unit.Data.Name.GetValue(), unit.Data.Description.OrNull(), unit.Version).Should().Be(("Transporte terrestre", null, 4L));
    }

    [Fact]
    public void Un_cambio_invalido_no_deja_rastro()
    {
        var unit = Registered();

        unit.Change(Data(string.Empty), Ana).Error.Should().Be(DomainErrors.Validation.NameRequired);
        unit.Change(Data(description: new string('x', 501)), Ana).Error.Should().Be(BusinessUnitErrors.Validation.DescriptionTooLong);

        (unit.Data.Name.GetValue(), unit.Version).Should().Be(("Transportes", 1L));
    }
}
