namespace Mdm.Application.Geography.Places;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;

/// <summary>Un punto con su fuente, como llega.</summary>
public sealed record PointInput(decimal? Latitude, decimal? Longitude, string? Precision, string? SourceCode, string? SourceVersion);

/// <summary>TL-02: un puerto que UNECE aún no publica.</summary>
public sealed record RegisterPortCommand(string? UnLocode, string? OfficialName, Guid? ParentId) : ICommand<GeographyWritten>
{
    public string? NameWithoutDiacritics { get; init; }

    public IReadOnlyList<string>? Functions { get; init; }

    public string? UneceStatus { get; init; }

    public DateOnly? UneceStatusDate { get; init; }

    public string? IataCode { get; init; }

    public PointInput? GeoReference { get; init; }

    public string? SourceCode { get; init; }

    public string? SourceVersion { get; init; }

    public string? Reason { get; init; }
}

/// <summary>TL-04. Sin fecha del estado, se conserva la que hay; sin IATA, se quita.</summary>
public sealed record ChangePortCommand(Guid PlaceId, long ExpectedVersion) : ICommand<GeographyWritten>
{
    public IReadOnlyList<string>? Functions { get; init; }

    public string? UneceStatus { get; init; }

    public DateOnly? UneceStatusDate { get; init; }

    public string? IataCode { get; init; }

    public string? Reason { get; init; }
}

internal sealed class RegisterPortCommandHandler(GeoPlaceWriter writer) : ICommandHandler<RegisterPortCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(RegisterPortCommand request, CancellationToken cancellationToken)
    {
        if (PortForm.Check(request) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        var port = PortForm.Read(request);
        SourceCitation[] cited = port.Point is null ? [port.Source] : [port.Source, port.Point.Source];
        return await writer.RegisterAsync(
            cited, (AuditActions.GeoPortRegistered, GeographyWriter.Clean(request.Reason)), () => RegisterAsync(port, request.ParentId!.Value, cancellationToken), cancellationToken)
            .ConfigureAwait(false);
    }

    private async Task<Result<GeoPlace>> RegisterAsync(NewPort port, Guid parentId, CancellationToken ct)
    {
        var place = GeoPlace.RegisterPort(port, await writer.Places.GetParentAsync(parentId, ct).ConfigureAwait(false));
        return place.IsSuccess && await writer.Places.IsCodeTakenAsync(UnLocode.Scheme, port.UnLocode, ct).ConfigureAwait(false)
            ? Result<GeoPlace>.Failure(SuccessionErrors.CodeDuplicate)
            : place;
    }
}

internal sealed class ChangePortCommandHandler(GeoPlaceWriter writer) : ICommandHandler<ChangePortCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(ChangePortCommand request, CancellationToken cancellationToken)
    {
        var error = PortForm.CheckTrade(request.Functions, request.UneceStatus, request.IataCode) ?? PlaceForm.CheckRequiredReason(request.Reason);
        return error is not null
            ? GeographyWriter.Fail(error)
            : await writer.ChangeAsync(
                (request.PlaceId, request.ExpectedVersion),
                (AuditActions.GeoPortChanged, GeographyWriter.Clean(request.Reason)),
                place => Task.FromResult(place.ChangeTrade(PortForm.TradeOf(request.Functions!, request.UneceStatus!, request.IataCode) with { StatusDate = request.UneceStatusDate })),
                cancellationToken).ConfigureAwait(false);
    }
}

/// <summary>Lo que llega de un puerto: primero su forma y después sus valores.</summary>
internal static class PortForm
{
    public static string? Check(RegisterPortCommand port)
    {
        Func<string?>[] rules =
        [
            () => string.IsNullOrWhiteSpace(port.UnLocode) ? TradeLocationErrors.UnLocodeInvalid : null,
            () => PlaceForm.CheckOfficialName(port.OfficialName),
            () => GeographyWriter.Clean(port.NameWithoutDiacritics) is { } plain && PlaceForm.CheckOfficialName(plain) is not null ? PlaceErrors.PlainNameInvalid : null,
            () => port.ParentId is null ? PlaceErrors.ParentRequired : null,
            () => CheckTrade(port.Functions, port.UneceStatus, port.IataCode),
            () => port.UneceStatusDate is null ? PlaceErrors.StatusDateRequired : null,
            () => port.GeoReference is null ? null : CheckPoint(port.GeoReference),
            () => PlaceForm.CheckSource(port.SourceCode, port.SourceVersion),
            () => PlaceForm.CheckRequiredReason(port.Reason),
        ];
        return rules.Select(rule => rule()).FirstOrDefault(error => error is not null);
    }

    public static string? CheckTrade(IReadOnlyList<string>? functions, string? status, string? iataCode)
    {
        if (functions is null || functions.Any(f => GeographyLiterals.Find<TradeFunction>(f) is null))
        {
            return PlaceErrors.FunctionsInvalid;
        }

        return GeographyLiterals.Find<UneceStatus>(status) is null
            ? TradeLocationErrors.UneceStatusInvalid
            : TradeAttributes.Create(TradeOf(functions, status!, iataCode)).FirstErrorCode();
    }

    public static TradeData TradeOf(IReadOnlyList<string> functions, string status, string? iataCode) =>
        new([.. functions.Select(f => GeographyLiterals.Find<TradeFunction>(f)!)], GeographyLiterals.Find<UneceStatus>(status)!) { IataCode = GeographyWriter.Clean(iataCode) };

    /// <summary>Solo con lo que <see cref="Check"/> dio por bueno.</summary>
    public static NewPort Read(RegisterPortCommand port) => new(
        GeographyText.NormalizeCode(port.UnLocode!),
        port.OfficialName!.Trim(),
        TradeOf(port.Functions!, port.UneceStatus!, port.IataCode) with { StatusDate = port.UneceStatusDate })
    {
        PlainName = GeographyWriter.Clean(port.NameWithoutDiacritics),
        Source = new SourceCitation(port.SourceCode!, GeographyWriter.Clean(port.SourceVersion)),
        Point = port.GeoReference is { } point
            ? new PlacePoint(
                decimal.Round(point.Latitude!.Value, PlacePoint.Decimals),
                decimal.Round(point.Longitude!.Value, PlacePoint.Decimals),
                GeographyLiterals.Find<GeoPrecision>(point.Precision)!,
                new SourceCitation(point.SourceCode!, GeographyWriter.Clean(point.SourceVersion)))
            : null,
    };

    private static string? CheckPoint(PointInput point)
    {
        var isReadable = point is { Latitude: { } latitude, Longitude: { } longitude } && GeoPoint.IsLatitude(latitude) && GeoPoint.IsLongitude(longitude)
            && GeographyLiterals.Find<GeoPrecision>(point.Precision) is not null
            && PlaceForm.CheckSource(point.SourceCode, point.SourceVersion) is null;
        return isReadable ? null : PlaceErrors.PointInvalid;
    }
}
