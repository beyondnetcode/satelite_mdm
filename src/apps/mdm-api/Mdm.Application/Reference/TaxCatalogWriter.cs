namespace Mdm.Application.Reference;

using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.TaxCatalogs;

/// <summary>El código creado o cambiado y su nueva versión.</summary>
public sealed record TaxCatalogWritten(string CountryCode, string Code, long Version);

/// <summary>Qué código se escribe, con qué versión lo vio el cliente y qué asiento deja.</summary>
internal sealed record TaxCatalogWrite(TaxCatalogKey Key, long ExpectedVersion, string AuditStep);

/// <summary>
/// Secuencia común de las escrituras de un código tributario: existe (404), la versión coincide (412) y las reglas lo permiten (422 y 409). Una
/// que falla no guarda nada ni deja asiento. Es un dato de la plataforma: lo autoriza la presentación, solo al tenant interno (D-069).
///
/// <para>Ninguna coincide con la escritura de un servicio, que lee estos catálogos para saber si puede usar un código: o va antes o va después.</para>
/// </summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa y cuándo.
internal sealed class TaxCatalogWriter(ITaxCatalogRepository catalogs, IUnitOfWork unitOfWork, RequestAudit audit, BusinessClock clock)
#pragma warning restore S107
{
    public async Task<Result<TaxCatalogWritten>> WriteAsync(TaxCatalogWrite write, Func<TaxCatalogEntry, TaxCatalogOperation, Result> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var turn = await catalogs.LockAsync(ct).ConfigureAwait(false);
        await using (turn.ConfigureAwait(false))
        {
            var entry = await catalogs.GetAsync(write.Key, ct).ConfigureAwait(false);
            if (entry is null)
            {
                return Fail(TaxCatalogErrors.NotFound);
            }

            if (entry.Version != write.ExpectedVersion)
            {
                return Fail(ApplicationErrors.VersionMismatch);
            }

            var before = TaxCatalogAuditValues.Of(entry);
            var outcome = change(entry, new TaxCatalogOperation(actor.Value, clock.UtcNow));
            if (outcome.IsFailure)
            {
                return Fail(outcome.Error);
            }

            await catalogs.UpdateAsync(entry, ct).ConfigureAwait(false);
            return await SaveAsync(entry, EntryOf(entry, (write.AuditStep, actor.Value.GetValue()), before), ct).ConfigureAwait(false);
        }
    }

    /// <summary>Alta: no hay versión que comprobar. Los códigos de uno desactivado tampoco están libres.</summary>
    public async Task<Result<TaxCatalogWritten>> RegisterAsync(NewTaxCatalogEntry requested, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var registered = TaxCatalogEntry.Register(requested, new TaxCatalogOperation(actor.Value, clock.UtcNow));
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        var entry = registered.Value;
        var turn = await catalogs.LockAsync(ct).ConfigureAwait(false);
        await using (turn.ConfigureAwait(false))
        {
            if (await TakenAsync(entry, ct).ConfigureAwait(false) is { } taken)
            {
                return Fail(taken);
            }

            await catalogs.AddAsync(entry, ct).ConfigureAwait(false);
            return await SaveAsync(entry, EntryOf(entry, (AuditActions.TaxCatalogSteps.Registered, actor.Value.GetValue()), null), ct).ConfigureAwait(false);
        }
    }

    private async Task<string?> TakenAsync(TaxCatalogEntry entry, CancellationToken ct)
    {
        if (await catalogs.GetAsync(entry.Key, ct).ConfigureAwait(false) is not null)
        {
            return entry.Key.Kind.Errors.CodeNotUnique;
        }

        return await catalogs.OfficialCodeExistsAsync(entry, ct).ConfigureAwait(false) ? entry.Key.Kind.Errors.OfficialCodeNotUnique : null;
    }

    /// <summary>El asiento dice qué código es, cómo estaba y cómo queda, con todos sus tramos (G-805, G-806).</summary>
    private static AuditEntry EntryOf(TaxCatalogEntry entry, (string Step, string Actor) done, string? before) =>
        new(AuditActions.OfTaxCatalog(entry.Key.Kind, done.Step), entry.EntryId, null, done.Actor, null)
        {
            Change = new AuditedChange(entry.Key.Code, before, TaxCatalogAuditValues.Of(entry)),
        };

    private async Task<Result<TaxCatalogWritten>> SaveAsync(TaxCatalogEntry entry, AuditEntry done, CancellationToken ct)
    {
        audit.Record(done);
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure
            ? Fail(saved.Error)
            : Result<TaxCatalogWritten>.Success(new TaxCatalogWritten(entry.Key.CountryCode, entry.Key.Code, entry.Version));
    }

    private static Result<TaxCatalogWritten> Fail(string error) => Result<TaxCatalogWritten>.Failure(error);
}
