namespace Mdm.Application.BusinessUnits;

using Mdm.Application.Common;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>La unidad creada o cambiada y su nueva versión.</summary>
public sealed record BusinessUnitWritten(string Code, long Version);

/// <summary>Qué unidad se escribe, con qué versión la vio el cliente y qué asiento deja.</summary>
internal sealed record BusinessUnitWrite(string Code, long ExpectedVersion, string AuditAction);

/// <summary>
/// Secuencia común de las escrituras de una unidad de negocio: existe (404), la versión coincide (412) y las reglas lo permiten (422 y 409). Una que
/// falla no guarda nada ni deja asiento. Es un dato de la plataforma: lo autoriza la presentación, solo al tenant interno (D-069).
/// </summary>
internal sealed class BusinessUnitWriter(IBusinessUnitRepository units, IUnitOfWork unitOfWork, RequestAudit audit)
{
    public async Task<Result<BusinessUnitWritten>> WriteAsync(BusinessUnitWrite write, Func<BusinessUnit, ActorId, Result> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var unit = await units.GetAsync(write.Code, ct).ConfigureAwait(false);
        if (unit is null)
        {
            return Fail(BusinessUnitErrors.NotFound);
        }

        if (unit.Version != write.ExpectedVersion)
        {
            return Fail(ApplicationErrors.VersionMismatch);
        }

        var outcome = change(unit, actor.Value);
        if (outcome.IsFailure)
        {
            return Fail(outcome.Error);
        }

        await units.UpdateAsync(unit, ct).ConfigureAwait(false);
        return await SaveAsync(unit, new AuditEntry(write.AuditAction, unit.BusinessUnitId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
    }

    /// <summary>Alta: no hay versión que comprobar. El código de una desactivada tampoco está libre.</summary>
    public async Task<Result<BusinessUnitWritten>> RegisterAsync(BusinessUnitCode code, BusinessUnitData data, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var registered = BusinessUnit.Register(code, data, actor.Value);
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        var unit = registered.Value;
        if (await units.GetAsync(unit.Code.GetValue(), ct).ConfigureAwait(false) is not null)
        {
            return Fail(BusinessUnitErrors.CodeDuplicate);
        }

        await units.AddAsync(unit, ct).ConfigureAwait(false);
        return await SaveAsync(unit, new AuditEntry(AuditActions.BusinessUnitRegistered, unit.BusinessUnitId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
    }

    private async Task<Result<BusinessUnitWritten>> SaveAsync(BusinessUnit unit, AuditEntry entry, CancellationToken ct)
    {
        audit.Record(entry);
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<BusinessUnitWritten>.Success(new BusinessUnitWritten(unit.Code.GetValue(), unit.Version));
    }

    private static Result<BusinessUnitWritten> Fail(string error) => Result<BusinessUnitWritten>.Failure(error);
}
