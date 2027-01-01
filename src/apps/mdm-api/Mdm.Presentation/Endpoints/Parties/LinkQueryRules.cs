using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Services.Queries;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Los parámetros de consulta con forma propia de BU-01, BU-06, R-01, C-25, F-12, F-14 y X-01, y de S-25 y S-28. Un valor ilegible es un 400 con el nombre del suyo.</summary>
internal static class LinkQueryRules
{
    private static readonly (string Name, Func<string?, bool> IsReadable, string Error)[] Rules =
    [
        ("partyId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
        ("fromPartyId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
        ("toPartyId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
        ("establishmentId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
        ("mdmObjectId", v => QueryValues.Id(v) is not null, DomainErrors.Validation.IdRequired),
        ("mdmObjectType", v => ExternalReferenceEndpoints.PartyObjectOf(v) is not null, ExternalReferenceErrors.Validation.MdmObjectTypeInvalid),
        ("syncStatus", v => SyncStatus.Find(v) is not null, ExternalReferenceErrors.Validation.SyncStatusInvalid),
        ("reconciled", v => QueryValues.Flag(v) is not null, ServiceListErrors.BooleanInvalid),
        ("effectiveOnly", v => QueryValues.Flag(v) is not null, ServiceListErrors.BooleanInvalid),
        ("currentOnly", v => QueryValues.Flag(v) is not null, ServiceListErrors.BooleanInvalid),
        ("asOf", v => QueryValues.Date(v) is not null, PartyErrors.Validation.DateInvalid),
        ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
        ("page", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageInvalid),
        ("pageSize", v => QueryValues.Number(v) is not null, ApplicationErrors.Validation.PageSizeInvalid),
    ];

    /// <summary>El primer valor ilegible, o nulo.</summary>
    public static IResult? FirstUnreadable(HttpContext http)
    {
        var (name, _, error) = Array.Find(Rules, r => QueryValues.Text(http.Request.Query[r.Name]) is { } raw && !r.IsReadable(raw));
        return error is null ? null : FieldProblem(http, error, name);
    }

    /// <summary>400 de un campo concreto.</summary>
    public static IResult FieldProblem(HttpContext http, string error, string field) =>
        Problems.FromError(http, error, [new(ApplicationErrors.FieldDetail, field)]);
}
