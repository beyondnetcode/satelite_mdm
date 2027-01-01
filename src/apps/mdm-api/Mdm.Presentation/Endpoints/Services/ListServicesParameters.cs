using System.Globalization;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Services.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.Endpoints.Services;

/// <summary>Lee la cadena de consulta de S-01 y de S-21. Un valor ilegible es un 400 con su código, no un fallo genérico de enlace.</summary>
internal static class ListServicesParameters
{
    private static readonly string[] Includes = ["taxTreatments"];

    private static readonly (string Name, Func<string?, bool> IsReadable, string Error)[] Rules =
    [
        ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
        ("page", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageInvalid),
        ("pageSize", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageSizeInvalid),
        ("usableOnly", v => QueryValues.Flag(v) is not null, ServiceListErrors.BooleanInvalid),
        ("activationPending", v => QueryValues.Flag(v) is not null, ServiceListErrors.BooleanInvalid),
        ("isIntegratedLogisticsService", v => QueryValues.Flag(v) is not null, ServiceListErrors.BooleanInvalid),
        ("asOf", v => QueryValues.Date(v) is not null, PartyErrors.Validation.DateInvalid),
        ("updatedSince", v => Instant(v) is not null, PartyErrors.Validation.DateInvalid),
    ];

    public static Result<ListServicesQuery> Read(IQueryCollection query)
    {
        ArgumentNullException.ThrowIfNull(query);
        var includes = QueryValues.List(query["include"]);
        var error = FirstUnreadable(query) ?? (includes.Except(Includes).Any() ? PartyListErrors.IncludeInvalid : null);
        if (error is not null)
        {
            return Result<ListServicesQuery>.Failure(error);
        }

        return Result<ListServicesQuery>.Success(new ListServicesQuery
        {
            Search = QueryValues.Text(query["search"]),
            UsageKind = QueryValues.Text(query["usageKind"]),
            UsableOnly = QueryValues.Flag(query["usableOnly"]) ?? false,
            Status = QueryValues.Text(query["status"]),
            ActivationPending = QueryValues.Flag(query["activationPending"]),
            CategoryCode = QueryValues.Text(query["categoryCode"]),
            UnitOfMeasureCode = QueryValues.Text(query["unitOfMeasureCode"]),
            IsIntegratedLogisticsService = QueryValues.Flag(query["isIntegratedLogisticsService"]),
            AsOf = QueryValues.Date(query["asOf"]),
            UpdatedSince = Instant(query["updatedSince"]),
            IncludeTaxTreatments = includes.Count > 0,
            SortBy = QueryValues.Text(query["sortBy"]),
            SortOrder = QueryValues.Text(query["sortOrder"]),
            Limit = QueryValues.Number(query["limit"]),
            Cursor = QueryValues.Text(query["cursor"]),
            Page = QueryValues.Number(query["page"]),
            PageSize = QueryValues.Number(query["pageSize"]),
        });
    }

    public static Result<ListServiceHistoryQuery> ReadHistory(Guid serviceId, IQueryCollection query)
    {
        ArgumentNullException.ThrowIfNull(query);
        return FirstUnreadable(query) is { } error
            ? Result<ListServiceHistoryQuery>.Failure(error)
            : Result<ListServiceHistoryQuery>.Success(
                new ListServiceHistoryQuery(serviceId, QueryValues.Number(query["limit"]), QueryValues.Text(query["cursor"])));
    }

    private static string? FirstUnreadable(IQueryCollection query) =>
        Array.Find(Rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error;

    // El «+» del desfase llega como espacio si el cliente no lo codifica: sin desfase claro, se toma como UTC.
    private static DateTimeOffset? Instant(string? raw) =>
        DateTimeOffset.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var value) ? value : null;
}
