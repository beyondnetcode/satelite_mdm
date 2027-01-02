namespace Mdm.Application.Reference;

using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using Mdm.Domain.TaxCatalogs;

/// <summary>
/// Los valores de un código tributario tal como los guarda su asiento de auditoría (G-805). Es historia: se pueden añadir campos, no renombrarlos,
/// porque los asientos ya escritos no cambian. No lleva quién lo contrastó: lo dice <c>ActorId</c> en el asiento de marcarlo. Estos valores no se
/// podrán corregir.
/// </summary>
internal static class TaxCatalogAuditValues
{
    /// <summary>Con las tildes legibles: se guarda en una columna, no en una página.</summary>
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static string Of(TaxCatalogEntry entry) => JsonSerializer.Serialize(
        new Values(entry.OfficialCode.GetValue(), entry.Name.GetValue(), entry.Status == TaxCatalogStatus.Active, entry.Version)
        {
            Rates = entry.Key.Kind == TaxCatalogKind.DetractionCode
                ? [.. entry.Rates.Select(r => new Rate(r.RatePercent, r.Validity.From, r.Validity.To))]
                : null,
            VerifiedAt = entry.Verification?.At,
        },
        Json);

    private sealed record Values(string OfficialCode, string Name, bool IsActive, long Version)
    {
        /// <summary>Todos los tramos, también los vencidos; nulo en un tipo de afectación, que no los tiene.</summary>
        public IReadOnlyList<Rate>? Rates { get; init; }

        public DateTimeOffset? VerifiedAt { get; init; }
    }

    private sealed record Rate(decimal RatePercent, DateOnly ValidFrom, DateOnly? ValidTo);
}
