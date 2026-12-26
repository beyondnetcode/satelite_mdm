using System.Globalization;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Lee la cadena de consulta de P-01. Un valor ilegible es un 400 con su campo, no un fallo genérico de enlace.</summary>
internal static class ListPartiesParameters
{
    private static readonly string[] Includes = ["roles"];

    public static Result<ListPartiesQuery> Read(IQueryCollection query)
    {
        ArgumentNullException.ThrowIfNull(query);
        var includes = QueryValues.List(query["include"]);
        var error = FirstUnreadable(query)
            ?? (includes.Except(Includes).Any() ? PartyListErrors.IncludeInvalid : null)
            // Se rechaza: ignorarlo devolvería socios de otras unidades de negocio como si cumplieran el filtro.
            ?? (QueryValues.Text(query["businessUnitCode"]) is null ? null : PartyListErrors.BusinessUnitFilterNotSupported);
        if (error is not null)
        {
            return Result<ListPartiesQuery>.Failure(error);
        }

        return Result<ListPartiesQuery>.Success(new ListPartiesQuery
        {
            Search = QueryValues.Text(query["search"]),
            RoleTypeCodes = QueryValues.List(query["roleTypeCode"]),
            AsOf = QueryValues.Date(query["asOf"]),
            UpdatedSince = Instant(query["updatedSince"]),
            IncludeRoles = includes.Count > 0,
            Status = QueryValues.Text(query["status"]),
            Type = QueryValues.Text(query["type"]),
            CountryCode = QueryValues.Text(query["countryCode"]),
            SchemeCode = QueryValues.Text(query["schemeCode"]),
            IdentifierValue = QueryValues.Text(query["identifierValue"]),
            SortBy = QueryValues.Text(query["sortBy"]),
            SortOrder = QueryValues.Text(query["sortOrder"]),
            Limit = QueryValues.Number(query["limit"]),
            Cursor = QueryValues.Text(query["cursor"]),
            Page = QueryValues.Number(query["page"]),
            PageSize = QueryValues.Number(query["pageSize"]),
        });
    }

    private static string? FirstUnreadable(IQueryCollection query)
    {
        (string Name, Func<string?, bool> IsReadable, string Error)[] rules =
        [
            ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
            ("page", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageInvalid),
            ("pageSize", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageSizeInvalid),
            ("asOf", v => QueryValues.Date(v) is not null, PartyErrors.Validation.DateInvalid),
            ("updatedSince", v => Instant(v) is not null, PartyErrors.Validation.DateInvalid),
        ];
        return Array.Find(rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error;
    }

    // El «+» del desfase llega como espacio si el cliente no lo codifica: sin desfase claro, se toma como UTC.
    private static DateTimeOffset? Instant(string? raw) =>
        DateTimeOffset.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var value) ? value : null;
}
