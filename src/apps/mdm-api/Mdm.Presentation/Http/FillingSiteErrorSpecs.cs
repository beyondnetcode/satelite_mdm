using System.Collections.Frozen;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Parties;

namespace Mdm.Presentation.Http;

/// <summary>Errores de los lugares y las zonas de llenado (API-MDM-002, D-118).</summary>
internal static class FillingSiteErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All =
        Of(StatusCodes.Status422UnprocessableEntity, Unprocessable).Concat(Of(StatusCodes.Status409Conflict, Conflicts))
            .ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [PartyFillingSiteErrors.Validation.LocationIncomplete] = "location",
        [PartyFillingSiteErrors.Validation.LocationInvalid] = "location",
        [PartyFillingSiteErrors.Validation.CapacityOutOfRange] = "maxSimultaneousContainers",
        [PartyFillingSiteErrors.Validation.AccessReferenceTooLong] = "accessReference",
        [PartyFillingSiteErrors.Validation.ScheduleNotesTooLong] = "scheduleNotes",
        [PartyFillingSiteErrors.Validation.DangerousGoodsCodesInvalid] = "acceptedDangerousGoodsCodes",
        [FillingSiteListErrors.IdsRequired] = "ids",
        [FillingSiteListErrors.TooManyIds] = "ids",
        [FillingSiteListErrors.IdsInvalid] = "ids",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static (string Code, string Title, string Detail)[] Unprocessable =>
    [
        (PartyFillingSiteErrors.KindNotSupported, "El tipo de lugar de llenado no se admite", "Ese tipo no existe o está inactivo."),
        (PartyFillingSiteErrors.DangerousGoodsNotAccepted, "El lugar no admite carga peligrosa", "Marca que admite carga peligrosa para precisar qué IMO admite."),
        (PartyFillingSiteErrors.DangerousGoodsUnknown, "El IMO no existe", "Uno de los IMO admitidos no está en el catálogo."),
        (PartyFillingSiteErrors.LocationNotFound, "La ubicación no existe", "Ninguna ubicación del tenant tiene ese identificador."),
        (PartyFillingSiteErrors.LocationNotUsable, "La ubicación no admite usos nuevos", "Está inactiva o fuera de su vigencia."),
        (PartyFillingSiteErrors.CapacityExceedsSite, "La zona no cabe en el lugar", "La capacidad de una zona activa no supera la de su lugar."),
    ];

    private static (string Code, string Title, string Detail)[] Conflicts =>
    [
        (PartyFillingSiteErrors.EstablishmentClosed, "La sede está cerrada", "Una sede cerrada no abre ni reactiva lugares de llenado."),
        (PartyFillingSiteErrors.CodeNotUnique, "El código ya está en uso", "Otro lugar de llenado del socio, aunque esté cerrado, usa ese código; los códigos no se reutilizan."),
        (PartyFillingSiteErrors.Closed, "El lugar de llenado está cerrado", "Cerrar es definitivo: ni el lugar ni sus zonas cambian."),
        (PartyFillingSiteErrors.AlreadyActive, "El lugar de llenado ya está activo", "El lugar no está desactivado."),
        (PartyFillingSiteErrors.AlreadyInactive, "El lugar de llenado ya está desactivado", "El lugar ya se encuentra desactivado."),
        (PartyFillingSiteErrors.ZoneCodeNotUnique, "El código ya está en uso", "Otra zona del lugar, aunque esté desactivada, usa ese código."),
        (PartyFillingSiteErrors.ZoneAlreadyActive, "La zona ya está activa", "La zona no está desactivada."),
        (PartyFillingSiteErrors.ZoneAlreadyInactive, "La zona ya está desactivada", "La zona ya se encuentra desactivada."),
    ];

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Of(int status, (string Code, string Title, string Detail)[] specs) =>
        specs.Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(status, s.Code, s.Title, s.Detail)));
}
