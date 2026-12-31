namespace Mdm.Application.ExternalSystems;

using Mdm.Application.Common;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>El sistema creado o cambiado y su nueva versión.</summary>
public sealed record ExternalSystemWritten(Guid Id, string Code, long Version);

/// <summary>Qué sistema se escribe, con qué versión lo vio el cliente y qué asiento deja.</summary>
internal sealed record ExternalSystemWrite(string Code, long ExpectedVersion, string AuditAction, string? Reason = null);

/// <summary>
/// Secuencia común de las escrituras de un sistema externo: existe (404), la versión coincide (412) y las reglas lo permiten (422 y 409).
/// Una que falla no guarda nada ni deja asiento.
/// </summary>
internal sealed class ExternalSystemWriter(IExternalSystemRepository systems, IUnitOfWork unitOfWork, RequestAudit audit)
{
    public async Task<Result<ExternalSystemWritten>> WriteAsync(ExternalSystemWrite write, Func<ExternalSystem, ActorId, Result> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var system = await systems.GetAsync(write.Code, ct).ConfigureAwait(false);
        if (system is null)
        {
            return Fail(ExternalSystemErrors.NotFound);
        }

        if (system.Version != write.ExpectedVersion)
        {
            return Fail(ApplicationErrors.VersionMismatch);
        }

        var outcome = change(system, actor.Value);
        if (outcome.IsFailure)
        {
            return Fail(outcome.Error);
        }

        await systems.UpdateAsync(system, ct).ConfigureAwait(false);
        return await SaveAsync(system, new AuditEntry(write.AuditAction, system.ExternalSystemId, null, actor.Value.GetValue(), write.Reason), ct).ConfigureAwait(false);
    }

    /// <summary>Alta: no hay versión que comprobar. El código de uno desactivado tampoco está libre.</summary>
    public async Task<Result<ExternalSystemWritten>> RegisterAsync(SystemCode code, ExternalSystemData data, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var registered = ExternalSystem.Register(code, data, actor.Value);
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        if (await systems.GetAsync(code.GetValue(), ct).ConfigureAwait(false) is not null)
        {
            return Fail(ExternalSystemErrors.CodeDuplicate);
        }

        var system = registered.Value;
        await systems.AddAsync(system, ct).ConfigureAwait(false);
        return await SaveAsync(
            system, new AuditEntry(AuditActions.ExternalSystemRegistered, system.ExternalSystemId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
    }

    private async Task<Result<ExternalSystemWritten>> SaveAsync(ExternalSystem system, AuditEntry entry, CancellationToken ct)
    {
        audit.Record(entry);
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure
            ? Fail(saved.Error)
            : Result<ExternalSystemWritten>.Success(new ExternalSystemWritten(system.ExternalSystemId, system.Code.GetValue(), system.Version));
    }

    private static Result<ExternalSystemWritten> Fail(string error) => Result<ExternalSystemWritten>.Failure(error);
}
