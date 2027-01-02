namespace Mdm.Application.StateEvents;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.SuiteTenants;
using Mdm.Domain.Kernel;

/// <summary>Qué se vuelve a publicar.</summary>
public static class RepublishDatasets
{
    /// <summary>Los lugares, puertos incluidos (<c>mdm.place.state</c>): son de la plataforma.</summary>
    public const string Places = "Places";

    /// <summary>Las ubicaciones de un tenant o de todos (<c>mdm.location.state</c>).</summary>
    public const string Locations = "Locations";

    /// <summary>Los servicios de un tenant o de todos (<c>mdm.service.state</c>).</summary>
    public const string Services = "Services";
}

/// <summary>
/// EV-01 (D-096): deja en el outbox el estado vigente de un conjunto, sin cambiar ninguna versión. Recupera la copia de otro sistema o un
/// topic recreado sin reiniciar. <see cref="TenantId"/> no vale con <see cref="RepublishDatasets.Places"/>; sin él, los de todos.
/// </summary>
public sealed record RepublishStateCommand(string? Dataset, Guid? TenantId) : ICommand<RepublicationDto>;

/// <summary><c>Id</c> es el de su asiento de auditoría; <c>Count</c>, cuántos estados quedaron en el outbox.</summary>
public sealed record RepublicationDto(Guid Id, string Dataset, Guid? TenantId, int Count);

/// <summary>Escribe estados vigentes en el outbox.</summary>
public interface IStateRepublisher
{
    /// <summary>¿Hay un Kafka configurado? Sin él, lo que se escriba no saldría.</summary>
    bool IsEnabled { get; }

    /// <summary>Cuántos dejó en el outbox, o <c>null</c> si otra republicación sigue en curso.</summary>
    Task<int?> TryRepublishAsync(string dataset, Guid? tenantId, CancellationToken ct);
}

internal sealed class RepublishStateCommandValidator : AbstractValidator<RepublishStateCommand>
{
    public RepublishStateCommandValidator()
    {
        RuleFor(x => x.Dataset).Must(d => d is RepublishDatasets.Places or RepublishDatasets.Locations or RepublishDatasets.Services)
            .WithMessage(ApplicationErrors.Events.DatasetInvalid);
        RuleFor(x => x.TenantId).Null().When(x => x.Dataset == RepublishDatasets.Places)
            .WithMessage(ApplicationErrors.Events.TenantIdNotAllowed);
    }
}

#pragma warning disable S107 // Dependencias inyectadas: a quién se republica, dónde consta y quién lo hace.
internal sealed class RepublishStateCommandHandler(IStateRepublisher republisher, ISuiteTenantReadStore tenants, RequestAudit audit, IUnitOfWork unitOfWork)
#pragma warning restore S107
    : ICommandHandler<RepublishStateCommand, RepublicationDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<RepublicationDto>> Handle(RepublishStateCommand request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var actor = audit.Actor();
        if (actor.IsFailure || !republisher.IsEnabled)
        {
            return Fail(actor.IsFailure ? actor.Error : ApplicationErrors.Events.NotConfigured);
        }

        if (request.TenantId is { } tenantId && await tenants.GetAsync(tenantId, cancellationToken).ConfigureAwait(false) is null)
        {
            return Fail(DomainErrors.SuiteTenant.NotFound);
        }

        // Primero consta quién lo pidió: el trabajo va por tramos y puede cortarse a medias. Repetirlo no hace daño.
        var id = Guid.NewGuid();
        audit.Record(new AuditEntry(ActionOf(request.Dataset!), id, request.TenantId, actor.Value.GetValue(), null));
        var saved = await unitOfWork.TrySaveAsync(cancellationToken).ConfigureAwait(false);
        if (saved.IsFailure)
        {
            return Fail(saved.Error);
        }

        var count = await republisher.TryRepublishAsync(request.Dataset!, request.TenantId, cancellationToken).ConfigureAwait(false);
        return count is { } written
            ? Result<RepublicationDto>.Success(new RepublicationDto(id, request.Dataset!, request.TenantId, written))
            : Fail(ApplicationErrors.Events.RepublishInProgress);
    }

    private static string ActionOf(string dataset) => dataset switch
    {
        RepublishDatasets.Places => AuditActions.GeoPlacesRepublishRequested,
        RepublishDatasets.Locations => AuditActions.LocationsRepublishRequested,
        _ => AuditActions.ServicesRepublishRequested,
    };

    private static Result<RepublicationDto> Fail(string error) => Result<RepublicationDto>.Failure(error);
}
