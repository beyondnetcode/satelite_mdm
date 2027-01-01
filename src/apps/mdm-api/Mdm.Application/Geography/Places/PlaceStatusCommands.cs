namespace Mdm.Application.Geography.Places;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Domain.Kernel;

/// <summary>PL-09. Las ubicaciones y las sedes que usan el lugar lo conservan: solo deja de poder elegirse.</summary>
public sealed record DeactivatePlaceCommand(Guid PlaceId, long ExpectedVersion, string? Reason) : ICommand<GeographyWritten>;

/// <summary>PL-10.</summary>
public sealed record ReactivatePlaceCommand(Guid PlaceId, long ExpectedVersion, string? Reason) : ICommand<GeographyWritten>;

internal sealed class DeactivatePlaceCommandHandler(GeoPlaceWriter writer) : ICommandHandler<DeactivatePlaceCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(DeactivatePlaceCommand request, CancellationToken cancellationToken) =>
        GeographyWriter.CheckReason(request.Reason) is { } error
            ? GeographyWriter.Fail(error)
            : await writer.ChangeAsync(
                (request.PlaceId, request.ExpectedVersion),
                (AuditActions.GeoPlaceDeactivated, GeographyWriter.Clean(request.Reason)),
                async place => place.Deactivate(await writer.Places.GetUseAsync(request.PlaceId, cancellationToken).ConfigureAwait(false)),
                cancellationToken).ConfigureAwait(false);
}

internal sealed class ReactivatePlaceCommandHandler(GeoPlaceWriter writer) : ICommandHandler<ReactivatePlaceCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(ReactivatePlaceCommand request, CancellationToken cancellationToken) =>
        GeographyWriter.CheckReason(request.Reason) is { } error
            ? GeographyWriter.Fail(error)
            : await writer.ChangeAsync(
                (request.PlaceId, request.ExpectedVersion),
                (AuditActions.GeoPlaceReactivated, GeographyWriter.Clean(request.Reason)),
                async place => place.Reactivate(
                    place.State.ParentId is { } parent ? await writer.Places.GetParentAsync(parent, cancellationToken).ConfigureAwait(false) : null),
                cancellationToken).ConfigureAwait(false);
}
