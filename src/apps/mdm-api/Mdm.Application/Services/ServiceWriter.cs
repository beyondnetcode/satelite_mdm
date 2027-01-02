namespace Mdm.Application.Services;

using Mdm.Application.Common;
using Mdm.Application.Services.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Services;

/// <summary>Lo creado o cambiado y la nueva versión del servicio.</summary>
public sealed record ServiceWritten(Guid Id, long Version);

/// <summary>Quién pide la escritura, qué día es y si puede aprobar: lo que necesita lo que se comprueba antes de la versión.</summary>
internal sealed record ServiceRequester(ActorId Actor, DateOnly Today, bool CanApprove);

/// <summary>Qué servicio se escribe, con qué versión lo vio el cliente y qué asiento deja en la pista de auditoría.</summary>
internal sealed record ServiceWrite(Guid ServiceId, long ExpectedVersion, string AuditAction)
{
    public string? Reason { get; init; }

    /// <summary>Tratamiento o asociación que nombra la ruta, si es uno.</summary>
    public Guid? PartId { get; init; }

    /// <summary>La empresa y la unidad que se asocian y el día en que empieza, si se asocia; sin día, hoy.</summary>
    public (CompanyUnit Target, DateOnly? On)? CompanyUnit { get; init; }

    /// <summary>
    /// Comprobaciones previas a la versión, en el orden del contrato: que la parte exista (404), las fechas que dependen de ella (400) y los
    /// permisos que dependen del estado (403).
    /// </summary>
    public Func<Service, ServiceRequester, string?> Before { get; init; } = (_, _) => null;
}

/// <summary>
/// Secuencia común de las escrituras del servicio, en el orden del contrato (§2.2): el servicio y su parte existen (404), el portador puede
/// (403), la versión coincide (412), los catálogos (422) y el estado (409) lo permiten. Una que falla no guarda nada ni deja asiento, y una que
/// no cambia nada, tampoco. Mientras se decide y se guarda, ni los códigos tributarios ni las categorías ni las unidades cambian (D-119, D-130).
/// </summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa, si puede aprobar y cuándo.
internal sealed class ServiceWriter(
    IServiceRepository services, IServiceApprovalAccess access, IUnitOfWork unitOfWork, RequestAudit audit, BusinessClock clock)
#pragma warning restore S107
{
    public Task<Result<ServiceWritten>> WriteAsync(ServiceWrite write, Func<Service, ServiceOperation, Result> change, CancellationToken ct) =>
        WriteAsync(
            write,
            (service, operation) =>
            {
                var outcome = change(service, operation);
                return outcome.IsFailure ? Result<Guid>.Failure(outcome) : Result<Guid>.Success(write.PartId ?? write.ServiceId);
            },
            ct);

    public async Task<Result<ServiceWritten>> WriteAsync(ServiceWrite write, Func<Service, ServiceOperation, Result<Guid>> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor);
        }

        var requester = new ServiceRequester(actor.Value, clock.Today, await access.CanApproveAsync().ConfigureAwait(false));
        var service = await services.GetAsync(write.ServiceId, ct).ConfigureAwait(false);
        var error = service is null ? ServiceErrors.NotFound : CheckBefore(service, write, requester);
        if (error is not null)
        {
            return Result<ServiceWritten>.Failure(error);
        }

        var held = await services.HoldCatalogsAsync(ct).ConfigureAwait(false);
        await using (held.ConfigureAwait(false))
        {
            var outcome = change(service!, await OperationAsync(requester, write.CompanyUnit, ct).ConfigureAwait(false));
            return outcome.IsFailure ? Fail(outcome) : await ApplyAsync(service!, (write, requester.Actor, outcome.Value), ct).ConfigureAwait(false);
        }
    }

    private async Task<Result<ServiceWritten>> ApplyAsync(Service service, (ServiceWrite Write, ActorId Actor, Guid Subject) done, CancellationToken ct)
    {
        var (write, actor, subject) = done;
        var written = new ServiceWritten(subject, service.Version);
        if (service.Events.Count == 0)
        {
            return Result<ServiceWritten>.Success(written);
        }

        await services.UpdateAsync(service, ct).ConfigureAwait(false);
        var part = subject == write.ServiceId ? (Guid?)null : subject;
        audit.Record(new AuditEntry(write.AuditAction, write.ServiceId, part, actor.GetValue(), write.Reason));
        return await SaveAsync(written, ct).ConfigureAwait(false);
    }

    /// <summary>Alta: no hay versión que comprobar porque crea el agregado.</summary>
    public async Task<Result<ServiceWritten>> DraftAsync(Func<DateOnly, NewService> read, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor);
        }

        var requester = new ServiceRequester(actor.Value, clock.Today, CanApprove: false);
        var data = read(requester.Today);
        var held = await services.HoldCatalogsAsync(ct).ConfigureAwait(false);
        await using (held.ConfigureAwait(false))
        {
            var operation = await OperationAsync(requester, ct).ConfigureAwait(false);
            var drafted = Service.Draft(data, operation with { CodeTaken = await services.CodeExistsAsync(data.Code, ct).ConfigureAwait(false) });
            if (drafted.IsFailure)
            {
                return Fail(drafted);
            }

            var service = drafted.Value;
            await services.AddAsync(service, ct).ConfigureAwait(false);
            audit.Record(new AuditEntry(AuditActions.ServiceDrafted, service.ServiceId, null, actor.Value.GetValue(), null));
            return await SaveAsync(new ServiceWritten(service.ServiceId, service.Version), ct).ConfigureAwait(false);
        }
    }

    private static string? CheckBefore(Service service, ServiceWrite write, ServiceRequester requester) =>
        write.Before(service, requester) ?? (service.Version == write.ExpectedVersion ? null : ApplicationErrors.VersionMismatch);

    private async Task<ServiceOperation> OperationAsync(ServiceRequester requester, CancellationToken ct) =>
        new(requester.Actor, requester.Today, await services.GetCatalogsAsync(ct).ConfigureAwait(false)) { Now = clock.UtcNow, CanApprove = requester.CanApprove };

    private async Task<ServiceOperation> OperationAsync(ServiceRequester requester, (CompanyUnit Target, DateOnly? On)? companyUnit, CancellationToken ct)
    {
        var operation = await OperationAsync(requester, ct).ConfigureAwait(false);
        return companyUnit is var (target, on)
            ? operation with { CompanyUnit = await services.GetCompanyUnitAsync(target, (on ?? requester.Today, requester.Today), ct).ConfigureAwait(false) }
            : operation;
    }

    private async Task<Result<ServiceWritten>> SaveAsync(ServiceWritten written, CancellationToken ct)
    {
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved) : Result<ServiceWritten>.Success(written);
    }

    private static Result<ServiceWritten> Fail(Result failed) => Result<ServiceWritten>.Failure(failed);
}
