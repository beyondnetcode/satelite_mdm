using System.Collections.Frozen;
using Mdm.Domain.ExternalSystems;

namespace Mdm.Presentation.Http;

/// <summary>Errores del catálogo de sistemas externos (API-MDM-002 §3.7) y de referirse a uno de ellos.</summary>
internal static class ExternalSystemErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [ExternalSystemErrors.Validation.DescriptionTooLong] = "description",
        [ExternalSystemErrors.Validation.InstanceInvalid] = "instances",
        [ExternalSystemErrors.Validation.ObjectTypeInvalid] = "objectTypes",
        [ExternalSystemErrors.Validation.OriginInvalid] = "origin",
        [ExternalSystemErrors.Validation.OriginImmutable] = "origin",
        [ExternalReferenceErrors.Validation.MdmObjectFilterIncomplete] = "mdmObjectType",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() => new (string Code, int Status, string Title, string Detail)[]
    {
        (ExternalSystemErrors.CodeInvalid, StatusCodes.Status422UnprocessableEntity, "El código del sistema no es válido", "Empieza por letra y tiene de 2 a 50 letras, dígitos o guiones bajos."),
        (ExternalSystemErrors.InternalCodeUnknown, StatusCodes.Status422UnprocessableEntity, "El código no es de un sistema de la suite", "INTERNAL es solo para las siglas de la suite; elige GROUP o CUSTOMER."),
        (ExternalSystemErrors.InstanceCodeInvalid, StatusCodes.Status422UnprocessableEntity, "El código de una instancia no es válido", "Tiene hasta 50 letras, dígitos, guiones o guiones bajos y empieza por letra o dígito."),
        (ExternalSystemErrors.ObjectTypeCodeInvalid, StatusCodes.Status422UnprocessableEntity, "El código de un tipo de objeto no es válido", "Tiene hasta 50 letras, dígitos, guiones o guiones bajos y empieza por letra o dígito."),
        (ExternalSystemErrors.AppliesToInvalid, StatusCodes.Status422UnprocessableEntity, "Un tipo de objeto se aplica a algo desconocido", "Usa PARTY, ESTABLISHMENT, PARTY_ROLE o SERVICE."),
        (ExternalSystemErrors.EntryRemoved, StatusCodes.Status422UnprocessableEntity, "Las instancias y los tipos de objeto no se quitan", "Envía los que ya tiene y desactiva los que no se usen."),
        (ExternalSystemErrors.ObjectTypeRequired, StatusCodes.Status422UnprocessableEntity, "Falta un tipo de objeto activo", "Un sistema activo que admite referencias necesita al menos uno."),
        (ExternalSystemErrors.InstanceDuplicate, StatusCodes.Status409Conflict, "Una instancia está repetida", "Cada código de instancia aparece una sola vez."),
        (ExternalSystemErrors.ObjectTypeDuplicate, StatusCodes.Status409Conflict, "Un tipo de objeto está repetido", "Cada código de tipo de objeto aparece una sola vez."),
        (ExternalSystemErrors.CodeDuplicate, StatusCodes.Status409Conflict, "El código ya está en uso", "Otro sistema externo, aunque esté desactivado, usa ese código."),
        (ExternalSystemErrors.AlreadyActive, StatusCodes.Status409Conflict, "El sistema ya está activo", "El sistema no está desactivado."),
        (ExternalSystemErrors.AlreadyInactive, StatusCodes.Status409Conflict, "El sistema ya está desactivado", "El sistema ya se encuentra desactivado."),
        (ExternalReferenceErrors.SystemUnknown, StatusCodes.Status422UnprocessableEntity, "El sistema externo no existe", "No está en el catálogo de sistemas externos."),
        (ExternalReferenceErrors.SystemInactive, StatusCodes.Status422UnprocessableEntity, "El sistema externo está desactivado", "No admite códigos nuevos. Reactívalo o elige otro."),
        (ExternalReferenceErrors.SystemNotReferenceable, StatusCodes.Status422UnprocessableEntity, "El sistema externo no admite referencias", "Elige otro o permítelo en el catálogo."),
        (ExternalReferenceErrors.InstanceRequired, StatusCodes.Status422UnprocessableEntity, "Falta la instancia del sistema", "El sistema declara instancias: di a cuál pertenece el código."),
        (ExternalReferenceErrors.InstanceUnknown, StatusCodes.Status422UnprocessableEntity, "La instancia del sistema no existe", "Ese sistema no tiene una instancia con ese código."),
        (ExternalReferenceErrors.InstanceInactive, StatusCodes.Status422UnprocessableEntity, "La instancia del sistema está desactivada", "No admite códigos nuevos. Elige otra instancia."),
        (ExternalReferenceErrors.ObjectTypeUnknown, StatusCodes.Status422UnprocessableEntity, "El tipo de objeto no existe", "Ese sistema no tiene un tipo de objeto con ese código."),
        (ExternalReferenceErrors.ObjectTypeInactive, StatusCodes.Status422UnprocessableEntity, "El tipo de objeto está desactivado", "No admite códigos nuevos. Elige otro tipo de objeto."),
        (ExternalReferenceErrors.ObjectTypeNotApplicable, StatusCodes.Status422UnprocessableEntity, "El tipo de objeto no se aplica a lo que vinculas", "El catálogo del sistema dice a qué objetos se aplica cada tipo."),
        (ExternalReferenceErrors.TargetNotFound, StatusCodes.Status422UnprocessableEntity, "Lo que quieres vincular no existe", "Ningún socio, sede o rol del tenant tiene ese identificador."),
        (ExternalReferenceErrors.TargetNotActive, StatusCodes.Status409Conflict, "Ya no admite referencias externas", "Está archivado, fusionado, cerrado, terminado, descartado o descontinuado."),
        (ExternalReferenceErrors.KeyDuplicate, StatusCodes.Status409Conflict, "Ese código externo ya está en uso", "Ya se vinculó en MDM, aunque después se desvinculara; un código no se reutiliza."),
        (ExternalReferenceErrors.AlreadyUnlinked, StatusCodes.Status409Conflict, "La referencia ya está desvinculada", "Desvincular es definitivo."),
    }
    .Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(s.Status, s.Code, s.Title, s.Detail)))
    .Append(new(ExternalSystemErrors.NotFound, new ProblemSpec(
        StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ningún sistema externo tiene ese código.")))
    .Append(new(ExternalReferenceErrors.NotFound, new ProblemSpec(
        StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ninguna referencia externa tiene ese identificador.")));
}
