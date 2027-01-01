namespace Mdm.Application.Geography.Places;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Kernel;

/// <summary>PL-12: corrige un padre mal cargado. Un cambio por ley es una sucesión.</summary>
public sealed record MovePlaceCommand(Guid PlaceId, long ExpectedVersion, Guid? NewParentId, string? Reason) : ICommand<GeographyWritten>;

/// <summary>CD-02. Devuelve el identificador del código y la versión del lugar.</summary>
public sealed record AddPlaceCodeCommand(Guid PlaceId, long ExpectedVersion, CodeRefDto Code) : ICommand<GeographyWritten>
{
    public DateOnly? ValidFrom { get; init; }

    public string? SourceCode { get; init; }

    public string? SourceVersion { get; init; }
}

internal sealed class MovePlaceCommandHandler(GeoPlaceWriter writer) : ICommandHandler<MovePlaceCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(MovePlaceCommand request, CancellationToken cancellationToken)
    {
        var error = request.NewParentId is null ? PlaceErrors.NewParentRequired : PlaceForm.CheckRequiredReason(request.Reason);
        return error is not null
            ? GeographyWriter.Fail(error)
            : await writer.ChangeAsync(
                (request.PlaceId, request.ExpectedVersion),
                (AuditActions.GeoPlaceMoved, GeographyWriter.Clean(request.Reason)),
                async place => place.Move(
                    await writer.Places.GetParentAsync(request.NewParentId!.Value, cancellationToken).ConfigureAwait(false),
                    await writer.Places.GetMoveFactsAsync(request.PlaceId, request.NewParentId!.Value, cancellationToken).ConfigureAwait(false)),
                cancellationToken).ConfigureAwait(false);
    }
}

internal sealed class AddPlaceCodeCommandHandler(GeoPlaceWriter writer) : ICommandHandler<AddPlaceCodeCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(AddPlaceCodeCommand request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request.Code);
        if ((PlaceForm.CheckCode(request.Code) ?? PlaceForm.CheckSource(request.SourceCode, request.SourceVersion)) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        var added = new NewPlaceCode(Guid.NewGuid(), PlaceForm.ReadCode(request.Code))
        {
            ValidFrom = request.ValidFrom,
            Source = PlaceForm.ReadSource(request.SourceCode, request.SourceVersion),
        };
        var written = await writer.ChangeAsync(
            (request.PlaceId, request.ExpectedVersion),
            (AuditActions.GeoPlaceCodeAdded, null),
            place => AddAsync(place, added, cancellationToken),
            cancellationToken).ConfigureAwait(false);
        return written.IsFailure ? written : Result<GeographyWritten>.Success(new GeographyWritten(added.Id, written.Value.Version));
    }

    private async Task<Result> AddAsync(GeoPlace place, NewPlaceCode added, CancellationToken ct) =>
        await writer.CheckSourcesAsync([added.Source], ct).ConfigureAwait(false) is { } unknown
            ? Result.Failure(unknown)
            : place.AddCode(added, await writer.Places.GetCodeFactsAsync(added.Code, place.State.ParentId, ct).ConfigureAwait(false));
}
