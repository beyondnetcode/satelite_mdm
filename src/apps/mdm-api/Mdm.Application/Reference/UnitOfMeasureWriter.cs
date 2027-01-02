namespace Mdm.Application.Reference;

using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Units;

/// <summary>La unidad creada o cambiada y su nueva versión.</summary>
public sealed record UnitOfMeasureWritten(string Code, long Version);

/// <summary>Qué unidad se escribe, con qué versión la vio el cliente y qué asiento deja.</summary>
internal sealed record UnitOfMeasureWrite(string Code, long ExpectedVersion, string AuditAction);

/// <summary>
/// Secuencia común de las escrituras de una unidad: existe (404), la versión coincide (412) y las reglas lo permiten (422 y 409). Una que
/// falla no guarda nada ni deja asiento. Es un dato de la plataforma: lo autoriza la presentación, solo al tenant interno (D-069).
///
/// <para>Un cambio no coincide con la escritura de un servicio, que lee el catálogo para saber si puede usar un código: o va antes o va después.</para>
/// </summary>
internal sealed class UnitOfMeasureWriter(IUnitOfMeasureRepository units, IUnitOfWork unitOfWork, RequestAudit audit)
{
    public async Task<Result<UnitOfMeasureWritten>> WriteAsync(UnitOfMeasureWrite write, Func<UnitOfMeasure, ActorId, Result> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var turn = await units.LockAsync(ct).ConfigureAwait(false);
        await using (turn.ConfigureAwait(false))
        {
            var unit = await units.GetAsync(write.Code, ct).ConfigureAwait(false);
            if (unit is null)
            {
                return Fail(UnitOfMeasureErrors.NotFound);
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
            return await SaveAsync(unit, new AuditEntry(write.AuditAction, unit.UnitId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
        }
    }

    /// <summary>Alta: no hay versión que comprobar. El código de una desactivada tampoco está libre.</summary>
    public async Task<Result<UnitOfMeasureWritten>> RegisterAsync(NewUnitOfMeasure requested, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var registered = UnitOfMeasure.Register(requested, actor.Value);
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        var unit = registered.Value;
        if (await units.GetAsync(unit.Code.GetValue(), ct).ConfigureAwait(false) is not null)
        {
            return Fail(UnitOfMeasureErrors.CodeNotUnique);
        }

        await units.AddAsync(unit, ct).ConfigureAwait(false);
        return await SaveAsync(unit, new AuditEntry(AuditActions.UnitOfMeasureRegistered, unit.UnitId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
    }

    private async Task<Result<UnitOfMeasureWritten>> SaveAsync(UnitOfMeasure unit, AuditEntry entry, CancellationToken ct)
    {
        audit.Record(entry);
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<UnitOfMeasureWritten>.Success(new UnitOfMeasureWritten(unit.Code.GetValue(), unit.Version));
    }

    private static Result<UnitOfMeasureWritten> Fail(string error) => Result<UnitOfMeasureWritten>.Failure(error);
}
