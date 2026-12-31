using FluentAssertions;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

namespace Mdm.Domain.Test.ExternalSystems;

/// <summary>Reglas del catálogo de sistemas externos (API-MDM-002 §3.7, D-106).</summary>
public sealed class ExternalSystemTest
{
    private static readonly ActorId Ana = ActorId.Create("ana");
    private static readonly ExternalSystemObjectType Company = new("COMPANY", "Empresa", IsActive: true, ExternalObjectKinds.Party);
    private static readonly ExternalSystemInstance Production = new("PRD-100", "Producción", IsActive: true);

    private static readonly ExternalSystemData Sap = new("SAP", SystemOrigin.GROUP, AcceptsReferences: true) { Instances = [Production], ObjectTypes = [Company] };

    private static ExternalSystem Registered(ExternalSystemData? data = null, string code = "ERP") => ExternalSystem.Register(SystemCode.Create(code), data ?? Sap, Ana).Value;

    private static string ErrorOf(ExternalSystemData data, string code = "ERP") => ExternalSystem.Register(SystemCode.Create(code), data, Ana).Error;

    [Fact]
    public void Nace_activo_en_la_version_1_con_su_codigo_normalizado()
    {
        var system = Registered(code: " sap - prd ");

        system.Code.GetValue().Should().Be("SAP_PRD");
        system.Version.Should().Be(1);
        system.Status.Should().Be(ExternalSystemStatus.Active);
    }

    public static TheoryData<string, ExternalSystemData, string> Invalid => new()
    {
        { "1ERP", Sap, ExternalSystemErrors.CodeInvalid },
        { "E", Sap, ExternalSystemErrors.CodeInvalid },
        { "ERP", Sap with { Origin = SystemOrigin.INTERNAL }, ExternalSystemErrors.InternalCodeUnknown },
        { "ERP", Sap with { Name = "" }, DomainErrors.Validation.NameRequired },
        { "ERP", Sap with { Description = new string('x', 501) }, ExternalSystemErrors.Validation.DescriptionTooLong },
        { "ERP", Sap with { Instances = [Production with { Name = "" }] }, ExternalSystemErrors.Validation.InstanceInvalid },
        { "ERP", Sap with { ObjectTypes = [Company with { Code = "" }] }, ExternalSystemErrors.Validation.ObjectTypeInvalid },
        { "ERP", Sap with { Instances = [Production with { Code = "Ñ" }] }, ExternalSystemErrors.InstanceCodeInvalid },
        { "ERP", Sap with { ObjectTypes = [Company with { Code = "-A" }] }, ExternalSystemErrors.ObjectTypeCodeInvalid },
        { "ERP", Sap with { ObjectTypes = [Company with { AppliesTo = ExternalObjectKinds.None }] }, ExternalSystemErrors.AppliesToInvalid },
        { "ERP", Sap with { ObjectTypes = [Company with { IsActive = false }] }, ExternalSystemErrors.ObjectTypeRequired },
        { "ERP", Sap with { Instances = [Production, Production] }, ExternalSystemErrors.InstanceDuplicate },
        { "ERP", Sap with { ObjectTypes = [Company, Company] }, ExternalSystemErrors.ObjectTypeDuplicate },
    };

    [Theory]
    [MemberData(nameof(Invalid), DisableDiscoveryEnumeration = true)]
    public void Cada_regla_del_alta_tiene_su_codigo(string code, ExternalSystemData data, string error) => ErrorOf(data, code).Should().Be(error);

    [Fact]
    public void Sin_admitir_referencias_no_necesita_tipos_de_objeto() =>
        Registered(new ExternalSystemData("Almacenes", SystemOrigin.INTERNAL, AcceptsReferences: false), "WMS").Data.ObjectTypes.Should().BeEmpty();

    [Fact]
    public void Un_cambio_no_quita_entradas_ni_toca_el_origen_de_la_suite()
    {
        var system = Registered();

        system.Change(Sap with { Instances = [] }, Ana).Error.Should().Be(ExternalSystemErrors.EntryRemoved);
        system.Change(Sap with { ObjectTypes = [] }, Ana).Error.Should().Be(ExternalSystemErrors.EntryRemoved);
        system.Change(Sap with { Origin = SystemOrigin.INTERNAL }, Ana).Error.Should().Be(ExternalSystemErrors.Validation.OriginImmutable);
        system.Change(Sap with { ObjectTypes = [Company with { IsActive = false }] }, Ana).Error.Should().Be(ExternalSystemErrors.ObjectTypeRequired);
        system.Version.Should().Be(1);

        system.Change(Sap with { Origin = SystemOrigin.CUSTOMER, Instances = [Production with { IsActive = false }] }, Ana).IsSuccess.Should().BeTrue();
        system.Version.Should().Be(2);
        system.Data.Origin.Should().Be(SystemOrigin.CUSTOMER);
        Registered(Sap with { Origin = SystemOrigin.INTERNAL }, "WMS").Change(Sap, Ana).Error.Should().Be(ExternalSystemErrors.Validation.OriginImmutable);
    }

    [Fact]
    public void Desactivado_se_corrige_sin_tipos_activos_y_no_se_reactiva_hasta_tener_uno()
    {
        var system = Registered();

        system.Activate(Ana).Error.Should().Be(ExternalSystemErrors.AlreadyActive);
        system.Deactivate(Ana).IsSuccess.Should().BeTrue();
        system.Deactivate(Ana).Error.Should().Be(ExternalSystemErrors.AlreadyInactive);
        system.Change(Sap with { ObjectTypes = [Company with { IsActive = false }] }, Ana).IsSuccess.Should().BeTrue();
        system.Activate(Ana).Error.Should().Be(ExternalSystemErrors.ObjectTypeRequired);
        system.Change(Sap, Ana).IsSuccess.Should().BeTrue();
        system.Activate(Ana).IsSuccess.Should().BeTrue();
        system.Version.Should().Be(5);
    }

    [Fact]
    public void A_que_se_aplica_un_tipo_se_lee_en_orden_y_sin_valores_es_a_todo()
    {
        ExternalObjectKindNames.Of(ExternalObjectKindNames.Parse(["SERVICE", " PARTY ", "PARTY"])).Should().Equal("PARTY", "SERVICE");
        ExternalObjectKindNames.Parse(null).Should().Be(ExternalObjectKinds.All);
        ExternalObjectKindNames.Parse([]).Should().Be(ExternalObjectKinds.All);
        ExternalObjectKindNames.Parse(["PARTY", "LOCATION"]).Should().Be(ExternalObjectKinds.None);
    }
}
