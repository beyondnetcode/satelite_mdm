using System.Collections.Frozen;
using Mdm.Domain.Units;

namespace Mdm.Presentation.Http;

/// <summary>Errores de las unidades de medida (SC-11 a SC-15 de API-MDM-004).</summary>
internal static class UnitOfMeasureErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [UnitOfMeasureErrors.Validation.UnEce20CodeInvalid] = "unEce20Code",
        [UnitOfMeasureErrors.Validation.TaxCodesInvalid] = "taxCodes",
        [UnitOfMeasureErrors.Validation.TaxCodesDuplicate] = "taxCodes",
        [UnitOfMeasureErrors.Validation.DimensionInvalid] = "dimension",
        [UnitOfMeasureErrors.Validation.FactorInvalid] = "conversion.factor",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() => new (string Code, int Status, string Title, string Detail)[]
    {
        (UnitOfMeasureErrors.CodeInvalid, StatusCodes.Status422UnprocessableEntity, "El código de la unidad no es válido", "Empieza por letra y tiene de 2 a 50 letras, dígitos o guiones bajos."),
        (UnitOfMeasureErrors.CodeImmutable, StatusCodes.Status422UnprocessableEntity, "El código no se puede cambiar", "El código del cuerpo tiene que ser el de la unidad."),
        (UnitOfMeasureErrors.NotConvertible, StatusCodes.Status422UnprocessableEntity, "Esta unidad no se convierte", "Solo tienen equivalencia las unidades de masa, volumen, longitud y tiempo."),
        (UnitOfMeasureErrors.ReferenceMismatch, StatusCodes.Status422UnprocessableEntity, "La unidad de referencia no es la de su magnitud", "Usa KGM en masa, MTQ en volumen, MTR en longitud y SEC en tiempo."),
        (UnitOfMeasureErrors.CodeNotUnique, StatusCodes.Status409Conflict, "El código ya está en uso", "Otra unidad, aunque esté desactivada, usa ese código."),
        (UnitOfMeasureErrors.AlreadyActive, StatusCodes.Status409Conflict, "La unidad ya está activa", "La unidad no está desactivada."),
        (UnitOfMeasureErrors.AlreadyInactive, StatusCodes.Status409Conflict, "La unidad ya está desactivada", "La unidad ya se encuentra desactivada."),
    }
    .Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(s.Status, s.Code, s.Title, s.Detail)))
    .Append(new(UnitOfMeasureErrors.NotFound, new ProblemSpec(
        StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ninguna unidad de medida tiene ese código.")));
}
