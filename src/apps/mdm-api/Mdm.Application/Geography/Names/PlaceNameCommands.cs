namespace Mdm.Application.Geography.Names;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Imports.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Kernel;

/// <summary>Los nombres de un lugar, para cambiarlos.</summary>
public interface IPlaceNameRepository
{
    Task<PlaceNames?> GetAsync(Guid placeId, CancellationToken ct);

    /// <summary>Guarda con la unidad de trabajo del alcance; firma los cambios <paramref name="actor"/>.</summary>
    Task UpdateAsync(PlaceNames names, string actor, CancellationToken ct);
}

/// <summary>PL-05: corrige una errata. Un cambio de nombre por ley es una sucesión.</summary>
public sealed record CorrectOfficialNameCommand(Guid PlaceId, long ExpectedVersion, string? LanguageCode, string? OfficialName) : ICommand<GeographyWritten>
{
    public string? Reason { get; init; }
}

/// <summary>Un nombre no oficial, como llega.</summary>
public sealed record PlaceNameInput(string? Name, string? LanguageCode, string? Kind)
{
    public bool IsPreferred { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public string? SourceCode { get; init; }

    public string? SourceVersion { get; init; }
}

/// <summary>PL-07. Devuelve el identificador del nombre y la versión del lugar.</summary>
public sealed record AddPlaceNameCommand(Guid PlaceId, long ExpectedVersion, PlaceNameInput Name) : ICommand<GeographyWritten>;

/// <summary>PL-08. Sin fecha, hoy es su último día.</summary>
public sealed record ExpirePlaceNameCommand(Guid PlaceId, long ExpectedVersion, Guid NameId) : ICommand<GeographyWritten>
{
    public DateOnly? ValidTo { get; init; }

    public string? Reason { get; init; }
}

/// <summary>El lugar existe (404), la versión coincide (412) y los nombres admiten el cambio (422 o 409).</summary>
internal sealed class PlaceNameWriter(IPlaceNameRepository places, GeographyWriter writer)
{
    public DateOnly Today => writer.Today;

#pragma warning disable S107 // Qué se cambia y con qué versión, qué asiento deja, el cambio y la cancelación.
    public async Task<Result<GeographyWritten>> ChangeAsync(
        (Guid Id, long Version) target, (string Action, string? Reason) entry, Func<PlaceNames, Task<Result>> change, CancellationToken ct)
#pragma warning restore S107
    {
        var actor = writer.Actor();
        if (actor.IsFailure)
        {
            return GeographyWriter.Fail(actor.Error);
        }

        var names = await places.GetAsync(target.Id, ct).ConfigureAwait(false);
        if (names is null || names.Version != target.Version)
        {
            return GeographyWriter.Fail(names is null ? DomainErrors.Geography.PlaceNotFound : ApplicationErrors.VersionMismatch);
        }

        var outcome = await change(names).ConfigureAwait(false);
        if (outcome.IsFailure)
        {
            return GeographyWriter.Fail(outcome.Error);
        }

        var written = new GeographyWritten(target.Id, names.Version);
        if (names.Version == names.PersistedVersion)
        {
            return Result<GeographyWritten>.Success(written);
        }

        var who = actor.Value.GetValue();
        await places.UpdateAsync(names, who, ct).ConfigureAwait(false);
        return await writer.CommitAsync(written, (entry.Action, who, entry.Reason), ct).ConfigureAwait(false);
    }
}

internal sealed class CorrectOfficialNameCommandHandler(PlaceNameWriter writer) : ICommandHandler<CorrectOfficialNameCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(CorrectOfficialNameCommand request, CancellationToken cancellationToken)
    {
        var reason = GeographyWriter.Clean(request.Reason);
        var error = PlaceNames.CheckLanguage(request.LanguageCode) ?? PlaceNames.CheckName(request.OfficialName)
            ?? (reason is null ? GeoImportValidation.ReasonRequired : GeographyWriter.CheckReason(reason));
        return error is not null
            ? GeographyWriter.Fail(error)
            : await writer.ChangeAsync(
                (request.PlaceId, request.ExpectedVersion),
                (AuditActions.GeoPlaceNameCorrected, reason),
                names => Task.FromResult(names.Correct(request.LanguageCode!, request.OfficialName!, writer.Today)),
                cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class AddPlaceNameCommandHandler(PlaceNameWriter writer, ISourceCatalog sources) : ICommandHandler<AddPlaceNameCommand, GeographyWritten>
{
    private const int MaxSourceVersion = 50;

    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(AddPlaceNameCommand request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request.Name);
        var input = request.Name;
        var kind = PlaceNames.AddableKind(input.Kind);
        if (Check(input, kind) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        var entry = new PlaceNameEntry(Guid.NewGuid(), input.Name!.Trim(), input.LanguageCode!, kind!)
        {
            IsPreferred = input.IsPreferred,
            ValidFrom = input.ValidFrom,
            SourceCode = input.SourceCode!,
            SourceVersion = GeographyWriter.Clean(input.SourceVersion),
        };
        var written = await writer.ChangeAsync(
            (request.PlaceId, request.ExpectedVersion),
            (AuditActions.GeoPlaceNameAdded, null),
            async names => await sources.ExistsAsync(entry.SourceCode, cancellationToken).ConfigureAwait(false) ? names.Add(entry) : Result.Failure(GeoImportErrors.SourceUnknown),
            cancellationToken).ConfigureAwait(false);
        return written.IsFailure ? written : Result<GeographyWritten>.Success(new GeographyWritten(entry.Id, written.Value.Version));
    }

    private static string? Check(PlaceNameInput input, PlaceNameKind? kind) =>
        PlaceNames.CheckName(input.Name) ?? PlaceNames.CheckLanguage(input.LanguageCode)
        ?? (kind is null ? PlaceNameErrors.KindInvalid : null)
        ?? (string.IsNullOrWhiteSpace(input.SourceCode) ? GeoImportValidation.SourceCodeInvalid : null)
        ?? (GeographyWriter.Clean(input.SourceVersion)?.Length > MaxSourceVersion ? GeoImportValidation.SourceVersionInvalid : null);
}

internal sealed class ExpirePlaceNameCommandHandler(PlaceNameWriter writer) : ICommandHandler<ExpirePlaceNameCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(ExpirePlaceNameCommand request, CancellationToken cancellationToken) =>
        GeographyWriter.CheckReason(request.Reason) is { } error
            ? GeographyWriter.Fail(error)
            : await writer.ChangeAsync(
                (request.PlaceId, request.ExpectedVersion),
                (AuditActions.GeoPlaceNameExpired, request.Reason),
                names => Task.FromResult(names.Expire(request.NameId, request.ValidTo ?? writer.Today)),
                cancellationToken).ConfigureAwait(false);
}
