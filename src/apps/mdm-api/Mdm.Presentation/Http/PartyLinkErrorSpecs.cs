using System.Collections.Frozen;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;

namespace Mdm.Presentation.Http;

/// <summary>Errores de las unidades de negocio y de las relaciones entre socios, con sus catálogos (API-MDM-002, D-114).</summary>
internal static class PartyLinkErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All =
        NotFound().Concat(Forbidden()).Concat(Unprocessable()).Concat(Conflicts()).ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [BusinessUnitErrors.Validation.DescriptionTooLong] = "description",
        [PartyBusinessUnitErrors.Validation.BusinessUnitCodeRequired] = "businessUnitCode",
        [PartyBusinessUnitErrors.Validation.BusinessUnitCodeTooLong] = "businessUnitCode",
        [PartyBusinessUnitErrors.Validation.ObservationsTooLong] = "observations",
        [PartyBusinessUnitErrors.Validation.TooManySystems] = "systems",
        [PartyBusinessUnitErrors.Validation.SystemCodeRequired] = "systems",
        [PartyBusinessUnitErrors.Validation.SystemCodeTooLong] = "systems",
        [PartyBusinessUnitErrors.Validation.SystemInstanceCodeTooLong] = "systems",
        [PartyBusinessUnitErrors.Validation.ValidToRequired] = "validTo",
        [AssignmentListErrors.FilterCombinationInvalid] = "systemInstanceCode",
        [RelationshipKindErrors.Validation.RoleTypeCodesRequired] = "fromRoleTypeCodes",
        [RelationshipKindErrors.Validation.RoleTypeCodesTooMany] = "fromRoleTypeCodes",
        [RelationshipKindErrors.Validation.RoleTypeCodesDuplicate] = "fromRoleTypeCodes",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> NotFound() => new (string Code, string Detail)[]
    {
        (BusinessUnitErrors.NotFound, "Ninguna unidad de negocio tiene ese código."),
        (PartyRelationshipErrors.NotFound, "Ninguna relación del tenant tiene ese identificador."),
        (RelationshipKindErrors.NotFound, "Ningún tipo de relación tiene ese código."),
    }.Select(s => new KeyValuePair<string, ProblemSpec>(
        s.Code, new ProblemSpec(StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", s.Detail)));

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Forbidden() =>
    [
        new(AssignmentListErrors.FilterForbidden, new ProblemSpec(
            StatusCodes.Status403Forbidden, "auth.forbidden", "No tienes permiso", "Buscar por sistema o solo las efectivas es para quien puede ver organizaciones.")),
    ];

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Unprocessable() => new (string Code, string Title, string Detail)[]
    {
        (BusinessUnitErrors.CodeInvalid, "El código de la unidad de negocio no es válido", "Empieza por letra y tiene de 2 a 50 letras, dígitos o guiones bajos."),
        (PartyBusinessUnitErrors.BusinessUnitUnknown, "La unidad de negocio no existe", "Esa unidad de negocio no está en el catálogo."),
        (PartyBusinessUnitErrors.BusinessUnitInactive, "La unidad de negocio está desactivada", "Una unidad desactivada no se asigna a nadie más."),
        (PartyBusinessUnitErrors.SystemUnknown, "El sistema no existe", "Ningún sistema externo del tenant tiene ese código."),
        (PartyBusinessUnitErrors.SystemInactive, "El sistema está desactivado", "Un sistema desactivado no se añade a una unidad de negocio."),
        (PartyBusinessUnitErrors.SystemNotAssignable, "El sistema no se puede asignar", "Una unidad de negocio solo usa sistemas del grupo, no los de un cliente."),
        (PartyBusinessUnitErrors.SystemInstanceUnknown, "La instancia del sistema no existe", "Ese sistema no tiene una instancia con ese código."),
        (PartyBusinessUnitErrors.SystemInstanceInactive, "La instancia del sistema está desactivada", "Elige una instancia activa del sistema."),
        (PartyBusinessUnitErrors.SystemDuplicate, "El sistema está repetido", "Cada sistema va una sola vez en la unidad de negocio."),
        (PartyBusinessUnitErrors.SystemDateOutsideAssignment, "La fecha del sistema queda fuera de la asignación", "Un sistema se añade y se quita dentro de la vigencia de la asignación."),
        (PartyBusinessUnitErrors.ValidityOutsideRole, "La vigencia queda fuera del rol", "La asignación no sale de la vigencia del rol de empresa del grupo que la habilita."),
        (PartyRelationshipErrors.SelfReference, "Un socio no se relaciona consigo mismo", "Elige otro socio para uno de los dos extremos."),
        (PartyRelationshipErrors.KindUnknown, "El tipo de relación no existe", "Ese tipo de relación no existe o está inactivo."),
        (PartyRelationshipErrors.PartyNotFound, "Uno de los socios no existe", "Ningún socio del tenant tiene ese identificador."),
        (PartyRelationshipErrors.Cycle, "La relación cerraría un ciclo", "Un socio quedaría por encima de sí mismo en esa jerarquía."),
        (PartyRelationshipErrors.RoleRequired, "Falta un rol que el tipo de relación pide", "El socio de ese extremo no tiene ninguno de los roles de requiredRoleTypeCodes."),
        (PartyRelationshipErrors.RoleNotCurrent, "El rol que pide la relación no está vigente", "El socio de ese extremo tiene uno de los roles de requiredRoleTypeCodes, pero no el día en que empieza la relación."),
        (RelationshipKindErrors.RoleTypeUnknown, "El tipo de rol no existe", "Uno de los tipos de rol no está en el catálogo."),
        (RelationshipKindErrors.EndRuleRequired, "Ese extremo no puede quedar sin roles", "El tipo de relación pide al menos un rol en ese extremo."),
    }.Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(StatusCodes.Status422UnprocessableEntity, s.Code, s.Title, s.Detail)));

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Conflicts() => new (string Code, string Title, string Detail)[]
    {
        (BusinessUnitErrors.CodeDuplicate, "El código ya está en uso", "Otra unidad de negocio, aunque esté desactivada, usa ese código; los códigos no se reutilizan."),
        (BusinessUnitErrors.AlreadyActive, "La unidad de negocio ya está activa", "La unidad de negocio no está desactivada."),
        (BusinessUnitErrors.AlreadyInactive, "La unidad de negocio ya está desactivada", "La unidad de negocio ya se encuentra desactivada."),
        (PartyBusinessUnitErrors.RoleRequired, "Falta el rol de empresa del grupo vigente", "Solo tiene unidades de negocio un socio con un rol vigente y activo que las admita."),
        (PartyBusinessUnitErrors.Overlap, "La unidad de negocio ya está asignada en esas fechas", "Coincide con otra asignación de la misma unidad."),
        (PartyBusinessUnitErrors.Ended, "La asignación está terminada", "Terminar es definitivo: asigna la unidad de nuevo."),
        (PartyRelationshipErrors.PartyNotActive, "Uno de los socios ya no admite relaciones", "Un socio archivado o fusionado no empieza relaciones."),
        (PartyRelationshipErrors.Overlap, "Ya están relacionados en esas fechas", "Coincide con otra relación del mismo tipo entre los mismos dos socios."),
        (PartyRelationshipErrors.AlreadyEnded, "La relación ya terminó", "Terminar es definitivo: inicia otra relación."),
        (RelationshipKindErrors.RoleTypeInactive, "El tipo de rol está inactivo", "Un tipo de rol inactivo no se añade a una regla."),
        (RelationshipKindErrors.RoleInUse, "Hay relaciones vigentes o por empezar que dependen de ese rol", "Termínalas o anúlalas, o conserva el rol. La consulta de impacto dice cuáles son."),
    }.Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(StatusCodes.Status409Conflict, s.Code, s.Title, s.Detail)));
}
