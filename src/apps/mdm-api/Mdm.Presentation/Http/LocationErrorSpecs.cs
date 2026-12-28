using System.Collections.Frozen;
using Mdm.Domain.Locations;

namespace Mdm.Presentation.Http;

/// <summary>Errores de la ubicación (API-MDM-007). Los de su dirección son los mismos que los de una sede y están en <see cref="PartyErrorSpecs"/>.</summary>
internal static class LocationErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [LocationErrors.Validation.TypeCodeRequired] = "locationTypeCode",
        [LocationErrors.Validation.TypeCodeTooLong] = "locationTypeCode",
        [LocationErrors.Validation.PositionRequired] = "address",
        [LocationErrors.Validation.LatitudeInvalid] = "point.latitude",
        [LocationErrors.Validation.LongitudeInvalid] = "point.longitude",
        [LocationErrors.Validation.ElevationInvalid] = "point.elevationMeters",
        [LocationErrors.Validation.PrecisionInvalid] = "point.precision",
        [LocationErrors.Validation.PointSourceInvalid] = "point.source",
        [LocationErrors.Validation.PointSourceCodeRequired] = "point.sourceCode",
        [LocationErrors.Validation.PointSourceCodeNotAllowed] = "point.sourceCode",
        [LocationErrors.Validation.CapturedAtInvalid] = "point.capturedAt",
        [LocationErrors.Validation.ParentIdInvalid] = "parentLocationId",
        [LocationErrors.Validation.SchemeInvalid] = "scheme",
        [LocationErrors.Validation.ExternalSystemIdInvalid] = "externalSystemId",
        [LocationErrors.Validation.ExternalSystemRequired] = "externalSystemId",
        [LocationErrors.Validation.ExternalSystemNotAllowed] = "externalSystemId",
        [LocationErrors.Validation.GlnInvalid] = "value",
        [LocationErrors.Validation.IdentifierFilterIncomplete] = "identifierValue",
        [LocationErrors.Validation.DuplicateFilterRequired] = "name",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() => new (string Code, int Status, string Title, string Detail)[]
    {
        (LocationErrors.TypeUnknown, StatusCodes.Status422UnprocessableEntity, "El tipo de ubicación no existe", "Ese tipo no está activo en el catálogo."),
        (LocationErrors.ParentNotFound, StatusCodes.Status422UnprocessableEntity, "La ubicación que la contiene no existe", "Ninguna ubicación del tenant tiene ese identificador."),
        (LocationErrors.ParentCycle, StatusCodes.Status422UnprocessableEntity, "La ubicación se contendría a sí misma", "Elige otra ubicación que la contenga."),
        (LocationErrors.CountryImmutable, StatusCodes.Status422UnprocessableEntity, "El país de una ubicación no cambia", "Un sitio no se muda de país: registra otra ubicación."),
        (LocationErrors.AddressImmutable, StatusCodes.Status422UnprocessableEntity, "La dirección no se puede quitar", "Corrígela; quien usa la ubicación cuenta con ella."),
        (LocationErrors.PointSourceNotStorable, StatusCodes.Status422UnprocessableEntity, "La fuente del punto no permite conservarlo", "Esa fuente no existe o su licencia no permite guardar el punto."),
        (GeocodingErrors.NotConfigured, StatusCodes.Status503ServiceUnavailable, "La geocodificación no está configurada", "No hay un proveedor que proponga el punto; escríbelo a mano."),
        (GeocodingErrors.Unavailable, StatusCodes.Status503ServiceUnavailable, "El geocodificador no responde", "Inténtalo más tarde o escribe el punto a mano."),
        (LocationErrors.CodeNotUnique, StatusCodes.Status409Conflict, "El código ya está en uso", "Otra ubicación, aunque esté desactivada, usa ese código."),
        (LocationErrors.AlreadyActive, StatusCodes.Status409Conflict, "La ubicación ya está activa", "La ubicación no está desactivada."),
        (LocationErrors.AlreadyInactive, StatusCodes.Status409Conflict, "La ubicación ya está desactivada", "La ubicación ya se encuentra desactivada."),
        (LocationErrors.IdentifierDuplicate, StatusCodes.Status409Conflict, "El identificador ya está registrado", "Otra ubicación del tenant lo tiene en esas fechas."),
        (LocationErrors.IdentifierAlreadyEnded, StatusCodes.Status409Conflict, "El identificador ya terminó", "El identificador ya tiene fecha de fin."),
    }
    .Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(s.Status, s.Code, s.Title, s.Detail)))
    .Append(new(LocationErrors.NotFound, new ProblemSpec(
        StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "La ubicación, o el identificador suyo que se indica, no existe.")));
}
