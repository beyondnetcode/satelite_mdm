using System.Collections.Frozen;
using Mdm.Domain.Regional;

namespace Mdm.Presentation.Http;

/// <summary>Errores del catálogo de monedas (RS-05 a RS-08 de API-MDM-006).</summary>
internal static class CurrencyErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    /// <summary>Campo al que se atribuye cada código de validación.</summary>
    public static readonly FrozenDictionary<string, string> Fields = new Dictionary<string, string>
    {
        [CurrencyErrors.Validation.CodeInvalid] = "code",
        [CurrencyErrors.Validation.NumericCodeInvalid] = "numericCode",
        [CurrencyErrors.Validation.MinorUnitsInvalid] = "minorUnits",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() => new (string Code, string Title, string Detail)[]
    {
        (CurrencyErrors.CodeNotUnique, "El código ya está en uso", "Otra moneda, aunque esté desactivada, usa ese código."),
        (CurrencyErrors.NumericCodeNotUnique, "El código numérico ya está en uso", "Otra moneda, aunque esté desactivada, usa ese código numérico."),
        (CurrencyErrors.InUse, "La moneda está en uso", "Quítala antes de la configuración regional de los países que la tienen."),
        (CurrencyErrors.AlreadyActive, "La moneda ya está activa", "La moneda no está desactivada."),
        (CurrencyErrors.AlreadyInactive, "La moneda ya está desactivada", "La moneda ya se encuentra desactivada."),
    }
    .Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(StatusCodes.Status409Conflict, s.Code, s.Title, s.Detail)))
    .Append(new(CurrencyErrors.NotFound, new ProblemSpec(
        StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ninguna moneda del catálogo tiene ese código.")));
}
