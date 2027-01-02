using System.Collections.Frozen;
using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Http;

/// <summary>
/// Traduce el código estable de un <see cref="Result"/> fallido al estado HTTP y al <c>code</c> público
/// del contrato (§5). La correspondencia es una tabla explícita: nunca se interpreta el texto del código.
/// Excepción deliberada: todo <c>validation.*</c> es 400, porque la familia crece con cada regla de forma
/// y su estado no varía.
/// </summary>
public static class DomainErrorStatusMapper
{
    /// <summary><c>code</c> público de los fallos de validación; el detalle por campo va en <c>errors</c>.</summary>
    public const string ValidationFailed = "validation.failed";

    /// <summary>Escritura sin <c>If-Match</c> (la genera la presentación, no la aplicación).</summary>
    public const string PreconditionRequired = "precondition.required";

    private const string ValidationPrefix = "validation.";
    private const string UnknownField = "request";

    private static readonly FrozenDictionary<string, ProblemSpec> Specs = new Dictionary<string, ProblemSpec>
    {
        [DomainErrors.SuiteTenant.NotFound] = NotFound("El tenant indicado no existe."),
        [DomainErrors.Geography.CountryNotFound] = NotFound("El país indicado no está en el maestro."),
        [DomainErrors.Regional.CountryUnknown] = NotFound("Ese código no es de ningún país de ISO 3166-1."),
        [DomainErrors.Regional.SettingsNotFound] = NotFound("Ese país aún no tiene configuración regional."),
        [ApplicationErrors.VersionMismatch] = new(
            StatusCodes.Status412PreconditionFailed,
            "precondition.failed",
            "La versión cambió",
            "La versión vigente no es la que indica la precondición. Vuelve a leer el recurso y reintenta."),
        [PreconditionRequired] = new(
            StatusCodes.Status428PreconditionRequired,
            PreconditionRequired,
            "Falta la precondición If-Match",
            "La escritura exige If-Match con el ETag vigente del recurso; If-Match: * no se acepta."),
        [ApplicationErrors.Events.NotConfigured] = new(
            StatusCodes.Status503ServiceUnavailable,
            ApplicationErrors.Events.NotConfigured,
            "La publicación de eventos no está configurada",
            "Este entorno no tiene un Kafka al que publicar."),
        [ApplicationErrors.Tenants.DataErasureInProgress] = new(
            StatusCodes.Status503ServiceUnavailable,
            ApplicationErrors.Tenants.DataErasureInProgress,
            "Se están borrando los datos de la empresa",
            "La empresa pidió empezar de cero. Vuelve a intentarlo cuando termine el borrado."),
        [ApplicationErrors.Server.Busy] = new(
            StatusCodes.Status503ServiceUnavailable,
            ApplicationErrors.Server.Busy,
            "Hay otra operación sobre los mismos datos",
            "No se guardó nada. Espera lo que indica Retry-After y reintenta."),
        [ApplicationErrors.Events.RepublishInProgress] = new(
            StatusCodes.Status409Conflict,
            ApplicationErrors.Events.RepublishInProgress,
            "Ya hay una republicación en curso",
            "Espera a que termine y vuelve a pedirla."),
        [ApplicationErrors.UserRequired] = new(
            StatusCodes.Status401Unauthorized,
            ApplicationErrors.UserRequired,
            "Se requiere un usuario autenticado",
            "El portador no identifica a un usuario (falta el claim sub)."),
    }.ToFrozenDictionary(StringComparer.Ordinal);

    private static readonly FrozenDictionary<string, string> ValidationFields = new Dictionary<string, string>
    {
        [DomainErrors.Validation.CodeRequired] = "code",
        [DomainErrors.Validation.CodeTooLong] = "code",
        [DomainErrors.Validation.NameRequired] = "name",
        [DomainErrors.Validation.NameTooLong] = "name",
        [DomainErrors.Validation.ActorRequired] = "actor",
        [DomainErrors.Validation.ActorTooLong] = "actor",
        [DomainErrors.Validation.IdRequired] = "id",
        [DomainErrors.Validation.ReasonTooLong] = "reason",
        [DomainErrors.Validation.CurrenciesRequired] = "currencyCodes",
        [DomainErrors.Validation.UnknownCurrency] = "currencyCodes",
        [DomainErrors.Validation.TimeZonesRequired] = "timeZones",
        [DomainErrors.Validation.UnknownTimeZone] = "timeZones",
        [DomainErrors.Validation.UnknownLocale] = "formatLocale",
        [DomainErrors.Validation.MeasurementSystemInvalid] = "measurementSystem",
        [DomainErrors.Validation.WeekStartInvalid] = "weekStart",
        [DomainErrors.Validation.ClockCycleInvalid] = "clockCycle",
        [ApplicationErrors.Events.DatasetInvalid] = "dataset",
        [ApplicationErrors.Events.TenantIdNotAllowed] = "tenantId",
        [ApplicationErrors.Validation.IncludeInactiveInvalid] = "includeInactive",
        [ApplicationErrors.Validation.PageInvalid] = "page",
        [ApplicationErrors.Validation.PageSizeInvalid] = "pageSize",
        [ApplicationErrors.Validation.SortByInvalid] = "sortBy",
        [ApplicationErrors.Validation.SortOrderInvalid] = "sortOrder",
        [ApplicationErrors.Validation.StatusInvalid] = "status",
        [ApplicationErrors.Validation.SearchTooLong] = "search",
        [ApplicationErrors.Validation.ExpectedVersionInvalid] = "If-Match",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    // Una tabla por agregado; si un código está en dos, gana la primera.
    private static readonly FrozenDictionary<string, ProblemSpec>[] SpecTables =
    [
        Specs,
        PartyErrorSpecs.All,
        PartyLinkErrorSpecs.All,
        FillingSiteErrorSpecs.All,
        GeographyErrorSpecs.All,
        LocationErrorSpecs.All,
        ExternalSystemErrorSpecs.All,
        CurrencyErrorSpecs.All,
        UnitOfMeasureErrorSpecs.All,
        ServiceCategoryErrorSpecs.All,
        TaxCatalogErrorSpecs.All,
        ServiceErrorSpecs.All,
    ];

    private static readonly FrozenDictionary<string, string>[] FieldTables =
    [
        ValidationFields,
        PartyErrorSpecs.Fields,
        PartyLinkErrorSpecs.Fields,
        FillingSiteErrorSpecs.Fields,
        GeographyErrorSpecs.Fields,
        LocationErrorSpecs.Fields,
        ExternalSystemErrorSpecs.Fields,
        CurrencyErrorSpecs.Fields,
        UnitOfMeasureErrorSpecs.Fields,
        TaxCatalogErrorSpecs.Fields,
        ServiceErrorSpecs.Fields,
    ];

    /// <summary>Todos los códigos con fila propia en alguna tabla.</summary>
    internal static IEnumerable<string> Errors => SpecTables.SelectMany(t => t.Keys);

    /// <summary>Resuelve el código; <c>false</c> si es desconocido (el llamador responde 500 y lo registra).</summary>
    public static bool TryMap(string error, out ProblemSpec spec)
    {
        ArgumentNullException.ThrowIfNull(error);
        if (Array.Find(SpecTables, t => t.ContainsKey(error)) is { } table)
        {
            spec = table[error];
            return true;
        }

        if (error.StartsWith(ValidationPrefix, StringComparison.Ordinal))
        {
            spec = Validation();
            return true;
        }

        spec = default;
        return false;
    }

    /// <summary>Campo al que se atribuye un código de validación (<c>errors</c> del Problem Details).</summary>
    public static string FieldOf(string validationCode)
    {
        ArgumentNullException.ThrowIfNull(validationCode);
        return Array.Find(FieldTables, t => t.ContainsKey(validationCode))?[validationCode] ?? UnknownField;
    }

    private static ProblemSpec NotFound(string detail) => new(
        StatusCodes.Status404NotFound,
        "common.not_found",
        "Recurso no encontrado",
        detail);

    private static ProblemSpec Validation() => new(
        StatusCodes.Status400BadRequest,
        ValidationFailed,
        "La solicitud no es válida",
        "Corrige los campos indicados en errors y reintenta.");
}
