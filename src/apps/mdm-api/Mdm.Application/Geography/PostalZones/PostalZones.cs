namespace Mdm.Application.Geography.PostalZones;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>Zona postal con sus lugares.</summary>
public sealed record PostalZoneDto(Guid Id, string CountryCode, string Code, DateOnly ValidFrom, DateOnly? ValidTo)
{
    public bool IsCurrent { get; init; }

    public IReadOnlyList<PlaceRefDto> Places { get; init; } = [];

    public required SourceRefDto Source { get; init; }

    public required LicenseDto License { get; init; }

    public long Version { get; init; }

    public required AuditDto Audit { get; init; }
}

/// <summary>Filtros de PZ-01 ya validados.</summary>
public sealed record PostalZoneFilter(DateOnly Day)
{
    public string? CountryCode { get; init; }

    public string? CodePrefix { get; init; }

    public Guid? PlaceId { get; init; }

    public bool CurrentOnly { get; init; }
}

public interface IPostalZoneReadStore
{
    /// <summary>En orden de código.</summary>
    Task<StorePage<PostalZoneDto, PlacePosition>> ListAsync(PostalZoneFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct);

    Task<PostalZoneDto?> GetAsync(Guid id, DateOnly day, CancellationToken ct);
}

public interface IPostalZoneRepository
{
    Task<PostalZone?> GetAsync(Guid id, CancellationToken ct);

    /// <summary>Nulo si el país no declaró cómo son sus códigos postales.</summary>
    Task<PostalPolicy?> GetPolicyAsync(string countryCode, CancellationToken ct);

    /// <summary>Los que existan de esos.</summary>
    Task<IReadOnlyList<PostalPlace>> GetPlacesAsync(IReadOnlyList<Guid> ids, CancellationToken ct);

    /// <summary>¿Hay otra zona sin fecha de fin con ese código en el país?</summary>
    Task<bool> CodeExistsAsync(string countryCode, string code, CancellationToken ct);

    Task AddAsync(PostalZone zone, string actor, CancellationToken ct);

    Task UpdateAsync(PostalZone zone, string actor, CancellationToken ct);
}

/// <summary>PZ-01. Exige el país, el lugar o el comienzo del código.</summary>
public sealed record ListPostalZonesQuery : IQuery<CursorPage<PostalZoneDto>>
{
    public string? CountryCode { get; init; }

    public string? Code { get; init; }

    public Guid? PlaceId { get; init; }

    public bool CurrentOnly { get; init; }

    public int? Limit { get; init; }

    public string? Cursor { get; init; }
}

/// <summary>PZ-03.</summary>
public sealed record GetPostalZoneQuery(Guid Id) : IQuery<PostalZoneDto>;

/// <summary>PZ-02. Sin fecha, rige desde hoy.</summary>
public sealed record RegisterPostalZoneCommand(string? CountryCode, string? Code, IReadOnlyList<Guid>? PlaceIds, string? SourceCode) : ICommand<GeographyWritten>
{
    public DateOnly? ValidFrom { get; init; }

    public string? SourceVersion { get; init; }
}

/// <summary>PZ-04.</summary>
public sealed record ReplacePostalZonePlacesCommand(Guid ZoneId, long ExpectedVersion, IReadOnlyList<Guid>? PlaceIds) : ICommand<GeographyWritten>;

/// <summary>PZ-05. Sin fecha, hoy es su último día.</summary>
public sealed record ExpirePostalZoneCommand(Guid ZoneId, long ExpectedVersion) : ICommand<GeographyWritten>
{
    public DateOnly? ValidTo { get; init; }

    public string? Reason { get; init; }
}

internal sealed class ListPostalZonesQueryHandler(IPostalZoneReadStore store, TimeProvider clock) : IQueryHandler<ListPostalZonesQuery, CursorPage<PostalZoneDto>>
{
    private const int MinPrefix = 3;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<CursorPage<PostalZoneDto>>> Handle(ListPostalZonesQuery request, CancellationToken cancellationToken)
    {
        var prefix = PostalZone.NormalizeCode(request.Code);
        if (Check(request, prefix) is { } error)
        {
            return Result<CursorPage<PostalZoneDto>>.Failure(error);
        }

        var fingerprint = OpaqueCursor.FingerprintOf(request with { Limit = null, Cursor = null });
        var after = CursorLists.Resume<PlacePosition>(request.Cursor, fingerprint);
        if (after.IsFailure || after.Value is { Key: null })
        {
            return Result<CursorPage<PostalZoneDto>>.Failure(PartyListErrors.CursorInvalid);
        }

        var filter = new PostalZoneFilter(BusinessClock.Today(clock))
        {
            CountryCode = request.CountryCode,
            CodePrefix = prefix,
            PlaceId = request.PlaceId,
            CurrentOnly = request.CurrentOnly,
        };
        var page = await store.ListAsync(filter, CursorLists.SliceOf(after.Value, request.Limit), cancellationToken).ConfigureAwait(false);
        return Result<CursorPage<PostalZoneDto>>.Success(CursorLists.PageOf(page, fingerprint));
    }

    private static string? Check(ListPostalZonesQuery q, string? prefix)
    {
        if (q.Code is not null && prefix is null)
        {
            return PostalZoneErrors.CodeInvalid;
        }

        return CursorLists.CheckLimit(q.Limit)
            ?? (q.CountryCode is null && q.PlaceId is null && !(prefix?.Length >= MinPrefix) ? PartyListErrors.FilterRequired : null);
    }
}

internal sealed class GetPostalZoneQueryHandler(IPostalZoneReadStore store, TimeProvider clock) : IQueryHandler<GetPostalZoneQuery, PostalZoneDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PostalZoneDto>> Handle(GetPostalZoneQuery request, CancellationToken cancellationToken)
    {
        var zone = await store.GetAsync(request.Id, BusinessClock.Today(clock), cancellationToken).ConfigureAwait(false);
        return zone is null ? Result<PostalZoneDto>.Failure(PostalZoneErrors.NotFound) : Result<PostalZoneDto>.Success(zone);
    }
}

internal sealed class RegisterPostalZoneCommandHandler(IPostalZoneRepository zones, ISourceCatalog sources, GeographyWriter writer)
    : ICommandHandler<RegisterPostalZoneCommand, GeographyWritten>
{
    private const int MaxSourceVersion = 50;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(RegisterPostalZoneCommand request, CancellationToken cancellationToken)
    {
        var actor = writer.Actor();
        var code = PostalZone.NormalizeCode(request.Code);
        if ((actor.IsFailure ? actor.Error : Check(request, code)) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        if (!await sources.ExistsAsync(request.SourceCode!, cancellationToken).ConfigureAwait(false))
        {
            return GeographyWriter.Fail(GeoImportErrors.SourceUnknown);
        }

        var zone = PostalZone.Register(
            new PostalZoneState(Guid.NewGuid(), request.CountryCode!, code!, 0)
            {
                ValidFrom = request.ValidFrom ?? writer.Today,
                SourceCode = request.SourceCode!,
                SourceVersion = GeographyWriter.Clean(request.SourceVersion),
                PlaceIds = request.PlaceIds!,
            },
            await zones.GetPolicyAsync(request.CountryCode!, cancellationToken).ConfigureAwait(false),
            await zones.GetPlacesAsync(request.PlaceIds!, cancellationToken).ConfigureAwait(false));
        if (zone.IsFailure || await zones.CodeExistsAsync(request.CountryCode!, code!, cancellationToken).ConfigureAwait(false))
        {
            return GeographyWriter.Fail(zone.IsFailure ? zone.Error : PostalZoneErrors.CodeDuplicate);
        }

        var (who, state) = (actor.Value.GetValue(), zone.Value.State);
        await zones.AddAsync(zone.Value, who, cancellationToken).ConfigureAwait(false);
        return await writer.CommitAsync(new GeographyWritten(state.Id, state.Version), (AuditActions.GeoPostalZoneRegistered, who, null), cancellationToken).ConfigureAwait(false);
    }

    private static string? Check(RegisterPostalZoneCommand r, string? code)
    {
        (bool Invalid, string Error)[] rules =
        [
            (r.CountryCode is not { Length: 2 } country || !country.All(char.IsAsciiLetterUpper), PartyErrors.Validation.CountryCodeInvalid),
            (code is null, PostalZoneErrors.CodeInvalid),
            (!PostalZone.AreValid(r.PlaceIds), PostalZoneErrors.PlacesInvalid),
            (string.IsNullOrWhiteSpace(r.SourceCode), GeoImportValidation.SourceCodeInvalid),
            (GeographyWriter.Clean(r.SourceVersion)?.Length > MaxSourceVersion, GeoImportValidation.SourceVersionInvalid),
        ];
        return Array.Find(rules, x => x.Invalid).Error;
    }
}

/// <summary>La zona existe (404), la versión coincide (412) y admite el cambio.</summary>
internal sealed class PostalZoneWriter(IPostalZoneRepository zones, GeographyWriter writer)
{
    public DateOnly Today => writer.Today;

#pragma warning disable S107 // Qué se cambia y con qué versión, qué asiento deja, el cambio y la cancelación.
    public async Task<Result<GeographyWritten>> ChangeAsync(
        (Guid Id, long Version) target, (string Action, string? Reason) entry, Func<PostalZone, Task<Result>> change, CancellationToken ct)
#pragma warning restore S107
    {
        var actor = writer.Actor();
        var zone = actor.IsFailure ? null : await zones.GetAsync(target.Id, ct).ConfigureAwait(false);
        if (zone is null)
        {
            return GeographyWriter.Fail(actor.IsFailure ? actor.Error : PostalZoneErrors.NotFound);
        }

        var outcome = zone.State.Version == target.Version ? await change(zone).ConfigureAwait(false) : Result.Failure(ApplicationErrors.VersionMismatch);
        if (outcome.IsFailure)
        {
            return GeographyWriter.Fail(outcome.Error);
        }

        var who = actor.Value.GetValue();
        await zones.UpdateAsync(zone, who, ct).ConfigureAwait(false);
        return await writer.CommitAsync(new GeographyWritten(target.Id, zone.State.Version), (entry.Action, who, entry.Reason), ct).ConfigureAwait(false);
    }
}

internal sealed class ReplacePostalZonePlacesCommandHandler(PostalZoneWriter writer, IPostalZoneRepository zones)
    : ICommandHandler<ReplacePostalZonePlacesCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(ReplacePostalZonePlacesCommand request, CancellationToken cancellationToken) =>
        !PostalZone.AreValid(request.PlaceIds)
            ? GeographyWriter.Fail(PostalZoneErrors.PlacesInvalid)
            : await writer.ChangeAsync(
                (request.ZoneId, request.ExpectedVersion),
                (AuditActions.GeoPostalZoneChanged, null),
                async zone => zone.ReplacePlaces(request.PlaceIds!, await zones.GetPlacesAsync(request.PlaceIds!, cancellationToken).ConfigureAwait(false)),
                cancellationToken).ConfigureAwait(false);
}

internal sealed class ExpirePostalZoneCommandHandler(PostalZoneWriter writer) : ICommandHandler<ExpirePostalZoneCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(ExpirePostalZoneCommand request, CancellationToken cancellationToken) =>
        GeographyWriter.CheckReason(request.Reason) is { } error
            ? GeographyWriter.Fail(error)
            : await writer.ChangeAsync(
                (request.ZoneId, request.ExpectedVersion),
                (AuditActions.GeoPostalZoneExpired, request.Reason),
                zone => Task.FromResult(zone.Expire(request.ValidTo ?? writer.Today)),
                cancellationToken).ConfigureAwait(false);
}
