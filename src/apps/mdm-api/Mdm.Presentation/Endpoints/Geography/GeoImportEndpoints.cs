using System.Text.Json;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Common;
using Mdm.Application.Geography.Imports.Commands;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Presentation.Endpoints.Organization;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Geography;

/// <summary>Parámetros comunes de un endpoint de importación.</summary>
public readonly record struct GeoImportCall(Guid ImportId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Cuerpo de IM-05.</summary>
public sealed record DiffDecisionsBody(IReadOnlyList<DiffDecisionRequest>? Decisions);

/// <summary>La parte <c>metadata</c> de IM-02. La fecha llega como texto para que una ilegible sea un 400 con su campo.</summary>
internal sealed record ImportMetadataBody(string? SourceCode, string? SourceVersion, string? DataCutoffDate, string? Format, string? CountryCode);

/// <summary>
/// Importaciones de fuentes oficiales (API-MDM-003 §3.8): IM-01 a IM-07. Leer pide el scope de Geografía; subir, decidir, aprobar y rechazar
/// piden el suyo y ser el tenant interno (D-069). Quien sube un archivo no lo aprueba.
/// </summary>
public static class GeoImportEndpoints
{
    private const string Root = "/api/v1/geo/imports";
    private const string One = "/{importId:guid}";
    private const long MaxFileBytes = 50L * 1024 * 1024;

    /// <summary>El archivo más la parte <c>metadata</c> y los separadores del formulario.</summary>
    private const long MaxBodyBytes = MaxFileBytes + (1024 * 1024);

    private static readonly string[] ListFilters = ["sourceCode", "status"];
    private static readonly string[] Extensions = [".csv", ".txt", ".zip"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static IEndpointRouteBuilder MapGeoImportEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        var imports = app.MapGroup(Root).WithTags("Imports");
        imports.MapGet("/", ListAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        imports.MapPost("/", UploadAsync).RequireAuthorization(MdmPolicies.GeographyMaintain).WithMetadata(new RequestSizeLimitAttribute(MaxBodyBytes));
        imports.MapGet(One, GetAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        imports.MapGet(One + "/diffs", ListDiffsAsync).RequireAuthorization(MdmPolicies.GeographyRead);
        imports.MapPost(One + "/diff-decisions", ([AsParameters] GeoImportCall c, [FromBody] DiffDecisionsBody? body) =>
            ReviewAsync(c, version => new DecideImportDiffsCommand(c.ImportId, version, body?.Decisions ?? []), isAsync: false)).RequireAuthorization(MdmPolicies.GeographyApprove);
        imports.MapPost(One + "/approve", ([AsParameters] GeoImportCall c, [FromBody] ActionRequest? body) =>
            ReviewAsync(c, version => new ApproveGeoImportCommand(c.ImportId, version, body?.Reason), isAsync: true)).RequireAuthorization(MdmPolicies.GeographyApprove);
        imports.MapPost(One + "/reject", ([AsParameters] GeoImportCall c, [FromBody] ActionRequest? body) =>
            ReviewAsync(c, version => new RejectGeoImportCommand(c.ImportId, version, body?.Reason), isAsync: false)).RequireAuthorization(MdmPolicies.GeographyApprove);
        return app;
    }

    // IM-01
    private static async Task<IResult> ListAsync([AsParameters] RootCall c)
    {
        var query = c.Http.Request.Query;
        if (QueryValues.Text(query["limit"]) is { } raw && QueryValues.Number(raw) is null)
        {
            return Problems.FromError(c.Http, PartyListErrors.LimitInvalid);
        }

        var page = await c.Sender.Send(
            new ListGeoImportsQuery(QueryValues.Text(query["sourceCode"]), QueryValues.Text(query["status"]), QueryValues.Number(query["limit"]), QueryValues.Text(query["cursor"])),
            c.Ct).ConfigureAwait(false);
        if (page.IsFailure)
        {
            return page.Error == PartyListErrors.FilterRequired
                ? Problems.FromError(c.Http, page.Error, [new("requiredFilters", ListFilters)])
                : page.ToProblem(c.Http);
        }

        return TypedResults.Ok(new CursorResponse<GeoImportDto>(page.Value.Items, page.Value.NextCursor, page.Value.NextCursor is not null));
    }

    // IM-02
    private static async Task<IResult> UploadAsync([AsParameters] RootCall c)
    {
        if (!c.Http.Request.HasFormContentType)
        {
            return TypedResults.StatusCode(StatusCodes.Status415UnsupportedMediaType);
        }

        IFormCollection form;
        try
        {
            form = await c.Http.Request.ReadFormAsync(c.Ct).ConfigureAwait(false);
        }
        catch (InvalidDataException)
        {
            return Problems.FromError(c.Http, GeoImportValidation.FileRequired);
        }

        if (form.Files["file"] is not { Length: > 0 } file)
        {
            return Problems.FromError(c.Http, GeoImportValidation.FileRequired);
        }

        // El navegador puede mandar una ruta entera: solo interesa el nombre.
        var name = Path.GetFileName(file.FileName.Replace('\\', '/'));
        if (CheckFile(name, file.Length) is { } status)
        {
            return TypedResults.StatusCode(status);
        }

        var metadata = await ReadMetadataAsync(form, c.Ct).ConfigureAwait(false);
        if (metadata is null)
        {
            return Problems.FromError(c.Http, GeoImportValidation.MetadataRequired);
        }

        using var content = new MemoryStream((int)file.Length);
        await file.CopyToAsync(content, c.Ct).ConfigureAwait(false);
        var uploaded = await c.Sender.Send(new UploadGeoImportCommand(name, content.ToArray(), metadata), c.Ct).ConfigureAwait(false);
        return Accepted(c.Http, uploaded);
    }

    // IM-03
    private static async Task<IResult> GetAsync([AsParameters] GeoImportCall c)
    {
        var import = await c.Sender.Send(new GetGeoImportQuery(c.ImportId), c.Ct).ConfigureAwait(false);
        return import.IsFailure ? import.ToProblem(c.Http) : ETags.OkOrNotModified(c.Http, import.Value.Version, import.Value);
    }

    // IM-04
    private static async Task<IResult> ListDiffsAsync([AsParameters] GeoImportCall c)
    {
        var query = c.Http.Request.Query;
        (string Name, Func<string?, bool> IsReadable, string Error)[] rules =
        [
            ("limit", v => QueryValues.Number(v) is not null, PartyListErrors.LimitInvalid),
            ("requiresDecision", v => QueryValues.Flag(v) is not null, GeoImportValidation.RequiresDecisionInvalid),
        ];
        if (Array.Find(rules, r => QueryValues.Text(query[r.Name]) is { } raw && !r.IsReadable(raw)).Error is { } error)
        {
            return Problems.FromError(c.Http, error);
        }

        var page = await c.Sender.Send(
            new ListImportDiffsQuery(c.ImportId)
            {
                Kind = QueryValues.Text(query["kind"]),
                RequiresDecision = QueryValues.Flag(query["requiresDecision"]),
                Decision = QueryValues.Text(query["decision"]),
                ApplyStatus = QueryValues.Text(query["applyStatus"]),
                Limit = QueryValues.Number(query["limit"]),
                Cursor = QueryValues.Text(query["cursor"]),
            },
            c.Ct).ConfigureAwait(false);
        return page.IsFailure
            ? page.ToProblem(c.Http)
            : TypedResults.Ok(new CursorResponse<ImportDiffDto>(page.Value.Items, page.Value.NextCursor, page.Value.NextCursor is not null));
    }

    /// <summary>IM-05, IM-06 e IM-07: 202 si el trabajo sigue en segundo plano; si no, 204.</summary>
    private static async Task<IResult> ReviewAsync(GeoImportCall c, Func<long, IRequest<Result<ImportAcceptedDto>>> command, bool isAsync)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var reviewed = await c.Sender.Send(command(precondition.Version), c.Ct).ConfigureAwait(false);
        if (isAsync || reviewed.IsFailure)
        {
            return Accepted(c.Http, reviewed);
        }

        return Result<long>.Success(reviewed.Value.Version).ToNoContent(c.Http);
    }

    private static IResult Accepted(HttpContext http, Result<ImportAcceptedDto> outcome)
    {
        if (outcome.IsFailure)
        {
            return outcome.ToProblem(http);
        }

        ETags.Set(http, outcome.Value.Version);
        return TypedResults.Accepted($"{Root}/{outcome.Value.Id}", outcome.Value);
    }

    private static int? CheckFile(string name, long length)
    {
        if (length > MaxFileBytes)
        {
            return StatusCodes.Status413PayloadTooLarge;
        }

        return Extensions.Contains(Path.GetExtension(name), StringComparer.OrdinalIgnoreCase) ? null : StatusCodes.Status415UnsupportedMediaType;
    }

    /// <summary>Un cliente puede mandar la parte como campo de texto o, si le puso <c>Content-Type</c>, como un archivo más.</summary>
    private static async Task<ImportMetadataInput?> ReadMetadataAsync(IFormCollection form, CancellationToken ct)
    {
        try
        {
            ImportMetadataBody? body;
            if (form.Files["metadata"] is { } part)
            {
                await using var stream = part.OpenReadStream();
                body = await JsonSerializer.DeserializeAsync<ImportMetadataBody>(stream, Json, ct).ConfigureAwait(false);
            }
            else
            {
                body = form["metadata"] is [{ Length: > 0 } text] ? JsonSerializer.Deserialize<ImportMetadataBody>(text, Json) : null;
            }

            return body is null ? null : new ImportMetadataInput(body.SourceCode, body.SourceVersion, QueryValues.Date(body.DataCutoffDate), body.Format, body.CountryCode);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
