using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.ServiceCategories;

namespace Mdm.Domain.Test.ServiceCategories;

/// <summary>Reglas de las categorías de servicio (SC-06 a SC-10 de API-MDM-004, D-110).</summary>
public sealed class ServiceCategoryTest
{
    private static readonly ActorId Ana = ActorId.Create("ana");

    private static Result<ServiceCategory> Register(string? code = "INSPECTION", string? name = "Inspección", CategoryStatus? status = null) =>
        ServiceCategory.Register(new NewServiceCategory(CategoryCode.Create(code), Name.Create(name), status ?? CategoryStatus.Inactive), Ana);

    [Fact]
    public void Nace_en_el_estado_pedido_con_el_codigo_normalizado()
    {
        var category = Register(" carga-suelta  seca ", " Carga suelta ", CategoryStatus.Active).Value;

        (category.Code.GetValue(), category.Name.GetValue()).Should().Be(("CARGA_SUELTA_SECA", "Carga suelta"));
        (category.Version, category.Status).Should().Be((1, CategoryStatus.Active));
    }

    [Theory]
    [InlineData("A")]
    [InlineData("1A")]
    [InlineData("INSPECCIÓN")]
    public void El_codigo_empieza_por_letra_y_no_lleva_tildes(string code) => Register(code).Error.Should().Be(ServiceCategoryErrors.CodeInvalid);

    [Fact]
    public void El_nombre_es_obligatorio_al_registrar_y_al_cambiar()
    {
        var category = Register().Value;
        var tooLong = new string('x', Name.MaxLength + 1);

        Register(name: " ").Error.Should().Be(DomainErrors.Validation.NameRequired);
        Register(name: tooLong).Error.Should().Be(DomainErrors.Validation.NameTooLong);
        category.Change(Name.Create(tooLong), CategoryStatus.Active, Ana).Error.Should().Be(DomainErrors.Validation.NameTooLong);
        (category.Version, category.Status).Should().Be((1, CategoryStatus.Inactive));
    }

    [Fact]
    public void Un_cambio_puede_cambiar_tambien_el_estado_en_la_misma_version()
    {
        var category = Register().Value;

        category.Change(Name.Create("Inspecciones"), CategoryStatus.Active, Ana).IsSuccess.Should().BeTrue();
        category.Change(Name.Create("Inspección"), null, Ana).IsSuccess.Should().BeTrue();

        (category.Name.GetValue(), category.Status, category.Version, category.PersistedVersion).Should().Be(("Inspección", CategoryStatus.Active, 3, 1));
    }

    [Fact]
    public void Se_activa_y_se_desactiva_y_repetirlo_se_dice()
    {
        var category = Register().Value;

        category.Deactivate(Ana).Error.Should().Be(ServiceCategoryErrors.AlreadyInactive);
        category.Activate(Ana).IsSuccess.Should().BeTrue();
        category.Activate(Ana).Error.Should().Be(ServiceCategoryErrors.AlreadyActive);
        category.Deactivate(Ana).IsSuccess.Should().BeTrue();
        category.Version.Should().Be(3);
    }

    [Fact]
    public void Sin_actor_no_se_escribe() => Register().Value.Activate(ActorId.Create(null)).Error.Should().Be(DomainErrors.Validation.ActorRequired);
}
