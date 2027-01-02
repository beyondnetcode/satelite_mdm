using System.Collections.Frozen;
using Mdm.Domain.TaxCatalogs;

namespace Mdm.Presentation.Http;

/// <summary>Errores de los catálogos tributarios (SC-16 a SC-27 de API-MDM-004). Cada catálogo los publica con su prefijo.</summary>
internal static class TaxCatalogErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [TaxCatalogErrors.Validation.OfficialCodeRequired] = "officialCode",
        [TaxCatalogErrors.Validation.OfficialCodeTooLong] = "officialCode",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() => new (string Code, int Status, string Title, string Detail)[]
    {
        (TaxCatalogErrors.RateInvalid, StatusCodes.Status422UnprocessableEntity, "La tasa no es válida", "Va de 0 a 100, con dos decimales como mucho."),
        (TaxCatalogErrors.RatesOverlap, StatusCodes.Status422UnprocessableEntity, "Los tramos se solapan", "Dos tramos de la tasa no pueden regir el mismo día."),
    }
    .Concat(Of(TaxCatalogKind.TaxAffectationType.Errors, "tipo de afectación"))
    .Concat(Of(TaxCatalogKind.DetractionCode.Errors, "código de detracción"))
    .Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(s.Status, s.Code, s.Title, s.Detail)))
    .Append(new(TaxCatalogErrors.NotFound, new ProblemSpec(
        StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ese país no tiene ese código en el catálogo.")));

    private static IEnumerable<(string Code, int Status, string Title, string Detail)> Of(TaxCatalogErrorSet errors, string noun) =>
    [
        (errors.CodeInvalid, StatusCodes.Status422UnprocessableEntity, "El código no es válido", "Lleva delante el país y un guion, como PE-10, y solo letras, dígitos y guiones."),
        (errors.OfficialCodeInvalid, StatusCodes.Status422UnprocessableEntity, "El código oficial no es válido", "Tiene de 1 a 10 letras o dígitos."),
        (errors.CodeImmutable, StatusCodes.Status422UnprocessableEntity, "El código no se puede cambiar", $"El código del cuerpo tiene que ser el del {noun}."),
        (errors.CodeNotUnique, StatusCodes.Status409Conflict, "El código ya está en uso", $"Otro {noun}, aunque esté desactivado, usa ese código."),
        (errors.OfficialCodeNotUnique, StatusCodes.Status409Conflict, "El código oficial ya está en uso", $"Otro {noun} del país, aunque esté desactivado, tiene ese código oficial."),
        (errors.AlreadyActive, StatusCodes.Status409Conflict, "Ya está activo", $"El {noun} no está desactivado."),
        (errors.AlreadyInactive, StatusCodes.Status409Conflict, "Ya está desactivado", $"El {noun} ya se encuentra desactivado."),
        (errors.AlreadyVerified, StatusCodes.Status409Conflict, "Ya está contrastado", $"Nadie cambió el {noun} desde que se contrastó con la fuente oficial."),
    ];
}
