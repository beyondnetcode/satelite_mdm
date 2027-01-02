using System.Collections.Frozen;
using Mdm.Application.Services.Queries;
using Mdm.Domain.Services;

namespace Mdm.Presentation.Http;

/// <summary>
/// Errores de los servicios (S-01 a S-28 de API-MDM-004): 403, 404, 409 y 422. Los <c>validation.*</c> de forma no están aquí: son 400 por su
/// prefijo.
/// </summary>
internal static class ServiceErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [ServiceErrors.Validation.InvoiceDescriptionTooLong] = "invoiceDescription",
        [ServiceErrors.Validation.CategoryRequired] = "categoryCode",
        [ServiceErrors.Validation.CategoryTooLong] = "categoryCode",
        [ServiceErrors.Validation.UnitRequired] = "unitOfMeasureCode",
        [ServiceErrors.Validation.UnitTooLong] = "unitOfMeasureCode",
        [ServiceErrors.Validation.ProfileTooLong] = "additionalDataProfileCode",
        [ServiceErrors.Validation.IntegratedRequired] = "isIntegratedLogisticsService",
        [ServiceErrors.Validation.UsagesCount] = "usages",
        [ServiceErrors.Validation.UsageKindInvalid] = "usageKind",
        [ServiceErrors.Validation.TreatmentsTooMany] = "taxTreatments",
        [ServiceErrors.Validation.SupplierRoleTooLong] = "requiredSupplierRoleTypeCode",
        [ServiceErrors.Validation.AffectationRequired] = "taxAffectationTypeCode",
        [ServiceErrors.Validation.AffectationTooLong] = "taxAffectationTypeCode",
        [ServiceErrors.Validation.DetractionTooLong] = "detractionCode",
        [ServiceErrors.Validation.CommentTooLong] = "comment",
        [ServiceErrors.Validation.PartyIdRequired] = "partyId",
        [ServiceListErrors.FilterCombinationInvalid] = "usableOnly",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() =>
    [
        new(ServiceErrors.NotFound, new ProblemSpec(
            StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "El servicio, o el uso, el tratamiento o la asociación suya que se indica, no existe.")),
        new(ServiceErrors.ApproverRequired, new ProblemSpec(
            StatusCodes.Status403Forbidden, "auth.forbidden", "No tienes permiso", "El servicio ya se activó una vez: este cambio lo hace quien puede aprobar.")),
        new(ServiceErrors.SelfApproval, new ProblemSpec(
            StatusCodes.Status403Forbidden,
            ServiceErrors.SelfApproval,
            "La activación la decide otra persona",
            "Quien dio de alta el servicio, lo editó en borrador o pidió su activación no puede aprobarla ni rechazarla.")),
        .. Of(StatusCodes.Status422UnprocessableEntity, Unprocessable()),
        .. Of(StatusCodes.Status409Conflict, Conflicts()),
        .. Of(StatusCodes.Status409Conflict, PartConflicts()),
        .. Assignments(),
    ];

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Of(int status, (string Code, string Title, string Detail)[] specs) =>
        specs.Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(status, s.Code, s.Title, s.Detail)));

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Assignments() =>
    [
        .. Of(StatusCodes.Status422UnprocessableEntity,
        [
            (ServiceErrors.AssignmentPartyUnknown, "La empresa no existe", "Ninguna organización tiene ese identificador."),
            (ServiceErrors.AssignmentUnitUnknown, "La unidad de negocio no existe", "Ninguna unidad de negocio tiene ese código."),
            (ServiceErrors.AssignmentUnitNotAssigned, "La unidad de negocio no está asignada a la empresa", "No lo está, o no cuenta el día en que empieza la asociación."),
        ]),
        .. Of(StatusCodes.Status409Conflict,
        [
            (ServiceErrors.AssignmentUnitInactive, "La unidad de negocio está desactivada", "Elige una unidad activa."),
            (ServiceErrors.AssignmentOverlap, "El uso ya está asociado a esa empresa y unidad en esas fechas", "Termina antes esa asociación o elige otras fechas."),
            (ServiceErrors.AssignmentAlreadyEnded, "La asociación ya está terminada", "Añade otra si se vuelve a usar."),
        ]),
    ];

    private static (string Code, string Title, string Detail)[] Unprocessable() =>
    [
        (ServiceErrors.CodeInvalid, "El código del servicio no es válido", "Tiene de 2 a 20 letras, números o guiones y no empieza por guion."),
        (ServiceErrors.CategoryUnknown, "La categoría no existe", "Ninguna categoría de servicio tiene ese código."),
        (ServiceErrors.UnitUnknown, "La unidad de medida no existe", "Ninguna unidad de medida tiene ese código."),
        (ServiceErrors.ProfileUnknown, "El perfil de datos adicionales no existe", "Ningún perfil tiene ese código."),
        (ServiceErrors.SupplierRoleOnlyPurchase, "El rol del proveedor solo va en la compra", "Quita requiredSupplierRoleTypeCode del uso de venta."),
        (ServiceErrors.SupplierRoleUnknown, "El tipo de rol no existe", "Ese tipo de rol no está en el catálogo de socios."),
        (ServiceErrors.CountryUnsupported, "El país no tiene catálogo tributario", "Todavía no hay tipos de afectación de ese país."),
        (ServiceErrors.AffectationUnknown, "El tipo de afectación no existe", "Ningún tipo de afectación de ese país tiene ese código."),
        (ServiceErrors.DetractionUnknown, "El código de detracción no existe", "Ningún código de detracción de ese país coincide."),
    ];

    private static (string Code, string Title, string Detail)[] Conflicts() =>
    [
        (ServiceErrors.CodeNotUnique, "El código ya está en uso", "Otro servicio, aunque esté descartado, usa ese código; los códigos no se reutilizan."),
        (ServiceErrors.CategoryInactive, "La categoría está desactivada", "Elige una categoría activa."),
        (ServiceErrors.UnitInactive, "La unidad de medida está desactivada", "Elige una unidad activa."),
        (ServiceErrors.ProfileInactive, "El perfil está desactivado", "Elige un perfil activo o ninguno."),
        (ServiceErrors.UnitLocked, "La unidad de medida ya no cambia", "El servicio ya se activó una vez. Da de alta otro con la unidad nueva."),
        (ServiceErrors.ValidFromLocked, "El inicio de la vigencia ya no cambia", "El servicio ya se activó una vez."),
        (ServiceErrors.NotDraft, "El servicio no es un borrador", "La operación solo vale en un borrador."),
        (ServiceErrors.NotActive, "El servicio no está activo", "La operación exige un servicio activo."),
        (ServiceErrors.NotBlocked, "El servicio no está bloqueado", "Solo se desbloquea un servicio bloqueado."),
        (ServiceErrors.Discontinued, "El servicio está descontinuado", "Un servicio descontinuado es de solo lectura."),
        (ServiceErrors.Discarded, "El servicio está descartado", "Un servicio descartado es de solo lectura."),
        (ServiceErrors.ActivationPending, "El servicio tiene una solicitud de activación pendiente", "Retira la solicitud para editar el borrador."),
        (ServiceErrors.ActivationNotRequested, "No hay ninguna solicitud de activación", "Pide antes la activación del borrador."),
        (ServiceErrors.RequirementsUnmet, "El servicio no cumple los requisitos de activación", "Revisa los requisitos de unmetRequirements."),
    ];

    private static (string Code, string Title, string Detail)[] PartConflicts() =>
    [
        (ServiceErrors.UsageDuplicate, "El servicio ya tiene ese uso", "Un servicio tiene como mucho un uso de venta y uno de compra."),
        (ServiceErrors.UsageLastOne, "Es el único uso del servicio", "Un servicio conserva siempre al menos un uso."),
        (ServiceErrors.UsageWasActivated, "El uso ya estuvo activo", "No se retira: bloquéalo."),
        (ServiceErrors.UsageAlreadyBlocked, "El uso ya está bloqueado", "El uso ya se encuentra bloqueado."),
        (ServiceErrors.UsageNotBlocked, "El uso no está bloqueado", "El uso ya está abierto."),
        (ServiceErrors.SupplierRoleInactive, "El tipo de rol está inactivo", "Elige un tipo de rol activo."),
        (ServiceErrors.AffectationInactive, "El tipo de afectación está desactivado", "Elige uno activo."),
        (ServiceErrors.DetractionInactive, "El código de detracción está desactivado", "Elige uno activo o ninguno."),
        (ServiceErrors.TreatmentOverlap, "Ya hay un tratamiento en esas fechas", "Vence antes el de ese país o elige otras fechas."),
        (ServiceErrors.TreatmentAlreadyEnded, "El tratamiento ya venció", "Su vigencia ya terminó."),
        (ServiceErrors.TreatmentLastCurrent, "Es el único tratamiento vigente del uso", "Añade antes el que lo reemplaza, o bloquea el uso."),
    ];
}
