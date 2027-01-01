using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;
using FluentAssertions;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

namespace Mdm.Domain.Test.ExternalReferences;

/// <summary>Las referencias externas contra el catálogo de sistemas (D-118).</summary>
public sealed class ExternalReferenceTest
{
    private static readonly ActorId Actor = ActorId.Create("ana");
    private static readonly ReferenceTarget Target = new(ExternalObjectKinds.Party, Guid.NewGuid());
    private static readonly TargetState Open = new(Target.Id, true);
    private static readonly ExternalKey Key = new("SAP", "PRD-100", "COMPANY", "1000");

    private static ExternalSystem SystemOf(ExternalSystemStatus? status = null, bool accepts = true, bool withInstances = true) =>
        ExternalSystem.Load(new ExternalSystemSnapshot(
            Guid.NewGuid(),
            "SAP",
            new ExternalSystemData("SAP", SystemOrigin.GROUP, accepts)
            {
                Instances = withInstances ? [new("PRD-100", "Producción", true), new("QAS", "Calidad", false)] : [],
                ObjectTypes = [new("COMPANY", "Empresa", true, ExternalObjectKinds.Party), new("OLD", "Antiguo", false, ExternalObjectKinds.All), new("SERVICE", "Servicio", true, ExternalObjectKinds.Service)],
            },
            status ?? ExternalSystemStatus.Active)
        {
            Audit = AuditValueObject.Create("x").GetValue(),
            Version = 1,
        });

    private static ReferenceFacts Facts(ExternalSystem? system = null) => new(system ?? SystemOf(), Open, KeyTaken: false);

    private static string? ErrorOf(ExternalKey key, ReferenceFacts facts) => ExternalReference.Link(key, Target, facts, Actor) is { IsFailure: true } failed ? failed.Error : null;

    [Fact]
    public void Nace_vinculada_en_la_version_1_con_su_socio_y_solo_se_desvincula_una_vez()
    {
        var reference = ExternalReference.Link(Key, Target, Facts(), Actor).Value;
        (reference.Status, reference.Version, reference.PartyId, reference.Key, reference.Target).Should().Be((SyncStatus.Linked, 1L, (Guid?)Target.Id, Key, Target));

        reference.Unlink(Actor).IsSuccess.Should().BeTrue();

        (reference.Status, reference.Version).Should().Be((SyncStatus.Unlinked, 2L));
        reference.Unlink(Actor).Error.Should().Be(ExternalReferenceErrors.AlreadyUnlinked);
        reference.Version.Should().Be(2);
    }

    [Theory]
    [InlineData("QAS", "COMPANY", ExternalReferenceErrors.InstanceInactive)]
    [InlineData("prd-100", "COMPANY", ExternalReferenceErrors.InstanceUnknown)]
    [InlineData(null, "COMPANY", ExternalReferenceErrors.InstanceRequired)]
    [InlineData("PRD-100", "company", ExternalReferenceErrors.ObjectTypeUnknown)]
    [InlineData("PRD-100", "OLD", ExternalReferenceErrors.ObjectTypeInactive)]
    [InlineData("PRD-100", "SERVICE", ExternalReferenceErrors.ObjectTypeNotApplicable)]
    [InlineData("PRD-100", "COMPANY", null)]
    public void La_instancia_y_el_tipo_casan_con_el_catalogo_letra_por_letra(string? instance, string type, string? error) =>
        ErrorOf(Key with { SystemInstance = instance, ObjectType = type }, Facts()).Should().Be(error);

    [Fact]
    public void El_sistema_existe_esta_activo_y_admite_referencias_en_ese_orden()
    {
        ErrorOf(Key, new ReferenceFacts(null, Open, false)).Should().Be(ExternalReferenceErrors.SystemUnknown);
        ErrorOf(Key, Facts(SystemOf(ExternalSystemStatus.Inactive, accepts: false))).Should().Be(ExternalReferenceErrors.SystemInactive);
        ErrorOf(Key, Facts(SystemOf(accepts: false))).Should().Be(ExternalReferenceErrors.SystemNotReferenceable);
    }

    [Fact]
    public void Un_sistema_sin_instancias_no_admite_ninguna()
    {
        var facts = Facts(SystemOf(withInstances: false));

        ErrorOf(Key, facts).Should().Be(ExternalReferenceErrors.InstanceUnknown);
        ErrorOf(Key with { SystemInstance = null }, facts).Should().BeNull();
    }

    [Fact]
    public void Primero_el_catalogo_despues_el_objeto_y_al_final_la_clave()
    {
        ErrorOf(Key with { ObjectType = "OLD" }, Facts() with { Target = null }).Should().Be(ExternalReferenceErrors.ObjectTypeInactive);
        ErrorOf(Key, Facts() with { Target = null, KeyTaken = true }).Should().Be(ExternalReferenceErrors.TargetNotFound);
        ErrorOf(Key, Facts() with { Target = Open with { IsOpen = false }, KeyTaken = true }).Should().Be(ExternalReferenceErrors.TargetNotActive);
        ErrorOf(Key, Facts() with { KeyTaken = true }).Should().Be(ExternalReferenceErrors.KeyDuplicate);
    }

    [Fact]
    public void Cada_dato_que_falta_o_se_pasa_dice_su_campo()
    {
        var (fifty, hundred) = (new string('A', 51), new string('1', 101));
        (ExternalKey Key, ReferenceTarget Target, string Code, string Field)[] cases =
        [
            (Key with { SystemCode = string.Empty }, Target, ExternalReferenceErrors.Validation.SystemCodeRequired, "systemCode"),
            (Key with { SystemCode = fifty }, Target, ExternalReferenceErrors.Validation.SystemCodeTooLong, "systemCode"),
            (Key with { SystemInstance = fifty }, Target, ExternalReferenceErrors.Validation.SystemInstanceTooLong, "systemInstance"),
            (Key with { ObjectType = string.Empty }, Target, ExternalReferenceErrors.Validation.ExternalObjectTypeRequired, "externalObjectType"),
            (Key with { ObjectType = fifty }, Target, ExternalReferenceErrors.Validation.ExternalObjectTypeTooLong, "externalObjectType"),
            (Key with { Key = string.Empty }, Target, ExternalReferenceErrors.Validation.ExternalKeyRequired, "externalKey"),
            (Key with { Key = hundred }, Target, ExternalReferenceErrors.Validation.ExternalKeyTooLong, "externalKey"),
            (Key, Target with { Kind = ExternalObjectKinds.None }, ExternalReferenceErrors.Validation.MdmObjectTypeInvalid, "mdmObjectType"),
            (Key, Target with { Id = Guid.Empty }, DomainErrors.Validation.IdRequired, "mdmObjectId"),
        ];
        foreach (var (key, target, code, field) in cases)
        {
            ExternalReference.CheckForm(key, target).Should().Be(new FieldError(code, field));
            ExternalReference.Link(key, target, new ReferenceFacts(null, null, false), Actor).Error.Should().Be(code, "la forma va antes que el catálogo");
        }
    }

    [Fact]
    public void La_clave_se_guarda_sin_espacios_alrededor_y_una_instancia_vacia_es_ninguna() =>
        ExternalKey.From(" SAP ", "  ", (" COMPANY", "00 10 ")).Should().Be(new ExternalKey("SAP", null, "COMPANY", "00 10"));
}
