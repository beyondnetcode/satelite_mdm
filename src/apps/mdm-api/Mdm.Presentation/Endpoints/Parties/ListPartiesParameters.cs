using System.Globalization;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Microsoft.Extensions.Primitives;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Lee la cadena de consulta de P-01. Un valor ilegible es un 400 con su campo, no un fallo genérico de enlace.</summary>
internal static class ListPartiesParameters
{
    private static readonly string[] Includes = ["roles"];

    public static Result<ListPartiesQuery> Read(IQueryCollection query)
    {
        ArgumentNullException.ThrowIfNull(query);
        var includes = Values(query["include"]);
        var error = FirstUnreadable(query)
            ?? (includes.Except(Includes).Any() ? PartyListErrors.IncludeInvalid : null)
            // Se rechaza: ignorarlo devolvería socios de otras unidades de negocio como si cumplieran el filtro.
            ?? (Text(query["businessUnitCode"]) is null ? null : PartyListErrors.BusinessUnitFilterNotSupported);
        if (error is not null)
        {
            return Result<ListPartiesQuery>.Failure(error);
        }

        return Result<ListPartiesQuery>.Success(new ListPartiesQuery
        {
            Search = Text(query["search"]),
            RoleTypeCodes = Values(query["roleTypeCode"]),
            AsOf = Date(query["asOf"]),
            UpdatedSince = Instant(query["updatedSince"]),
            IncludeRoles = includes.Count > 0,
            Status = Text(query["status"]),
            Type = Text(query["type"]),
            CountryCode = Text(query["countryCode"]),
            SchemeCode = Text(query["schemeCode"]),
            IdentifierValue = Text(query["identifierValue"]),
            SortBy = Text(query["sortBy"]),
            SortOrder = Text(query["sortOrder"]),
            Limit = Number(query["limit"]),
            Cursor = Text(query["cursor"]),
            Page = Number(query["page"]),
            PageSize = Number(query["pageSize"]),
        });
    }

    private static string? FirstUnreadable(IQueryCollection query)
    {
        (string Name, Func<string?, bool> IsReadable, string Error)[] rules =
        [
            ("limit", v => Number(v) is not null, PartyListErrors.LimitInvalid),
            ("page", v => Number(v) is not null, ApplicationErrors.Validation.PageInvalid),
            ("pageSize", v => Number(v) is not null, ApplicationErrors.Validation.PageSizeInvalid),
            ("asOf", v => Date(v) is not null, PartyErrors.Validation.DateInvalid),
            ("updatedSince", v => Instant(v) is not null, PartyErrors.Validation.DateInvalid),
        ];
        return Array.Find(rules, r => Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error;
    }

    /// <summary>Repetible o separado por comas.</summary>
    private static List<string> Values(StringValues raw) =>
        [.. raw.SelectMany(v => (v ?? string.Empty).Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)).Distinct()];

    private static string? Text(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    private static int? Number(string? raw) =>
        int.TryParse(raw, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var value) ? value : null;

    private static DateOnly? Date(string? raw) =>
        DateOnly.TryParseExact(raw, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var value) ? value : null;

    // El «+» del desfase llega como espacio si el cliente no lo codifica: sin desfase claro, se toma como UTC.
    private static DateTimeOffset? Instant(string? raw) =>
        DateTimeOffset.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var value) ? value : null;
}
