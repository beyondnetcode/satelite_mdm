namespace Mdm.Application.Reference;

using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Regional;

/// <summary>La moneda creada o cambiada y su nueva versión.</summary>
public sealed record CurrencyWritten(string Code, long Version);

/// <summary>Qué moneda se escribe, con qué versión la vio el cliente y qué asiento deja.</summary>
internal sealed record CurrencyWrite(string Code, long ExpectedVersion, string AuditAction, string? Reason = null);

/// <summary>
/// Secuencia común de las escrituras de una moneda: existe (404), la versión coincide (412) y las reglas lo permiten (409). Una que falla
/// no guarda nada ni deja asiento. Es un dato de la plataforma: lo autoriza la presentación, solo al tenant interno (D-069).
/// </summary>
internal sealed class CurrencyWriter(ICurrencyRepository currencies, IUnitOfWork unitOfWork, RequestAudit audit)
{
    public async Task<Result<CurrencyWritten>> WriteAsync(CurrencyWrite write, Func<Currency, ActorId, Task<Result>> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var currency = await currencies.GetAsync(write.Code, ct).ConfigureAwait(false);
        if (currency is null)
        {
            return Fail(CurrencyErrors.NotFound);
        }

        if (currency.Version != write.ExpectedVersion)
        {
            return Fail(ApplicationErrors.VersionMismatch);
        }

        var outcome = await change(currency, actor.Value).ConfigureAwait(false);
        if (outcome.IsFailure)
        {
            return Fail(outcome.Error);
        }

        await currencies.UpdateAsync(currency, ct).ConfigureAwait(false);
        return await SaveAsync(currency, new AuditEntry(write.AuditAction, currency.CurrencyId, null, actor.Value.GetValue(), write.Reason), ct).ConfigureAwait(false);
    }

    /// <summary>Alta: no hay versión que comprobar. El código y el número de una desactivada tampoco están libres.</summary>
    public async Task<Result<CurrencyWritten>> RegisterAsync(CurrencyCode code, CurrencyData data, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var registered = Currency.Register(code, data, actor.Value);
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        var currency = registered.Value;
        if (await currencies.GetAsync(code.GetValue(), ct).ConfigureAwait(false) is not null)
        {
            return Fail(CurrencyErrors.CodeNotUnique);
        }

        var free = await CheckNumericCodeAsync(currency, ct).ConfigureAwait(false);
        if (free.IsFailure)
        {
            return Fail(free.Error);
        }

        await currencies.AddAsync(currency, ct).ConfigureAwait(false);
        return await SaveAsync(
            currency, new AuditEntry(AuditActions.CurrencyRegistered, currency.CurrencyId, null, actor.Value.GetValue(), null), ct).ConfigureAwait(false);
    }

    /// <summary>El número de la moneda no es de otra.</summary>
    public async Task<Result> CheckNumericCodeAsync(Currency currency, CancellationToken ct) =>
        await currencies.IsNumericCodeTakenAsync(currency.NumericCode.GetValue(), currency.Code.GetValue(), ct).ConfigureAwait(false)
            ? Result.Failure(CurrencyErrors.NumericCodeNotUnique)
            : Result.Success();

    private async Task<Result<CurrencyWritten>> SaveAsync(Currency currency, AuditEntry entry, CancellationToken ct)
    {
        audit.Record(entry);
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<CurrencyWritten>.Success(new CurrencyWritten(currency.Code.GetValue(), currency.Version));
    }

    private static Result<CurrencyWritten> Fail(string error) => Result<CurrencyWritten>.Failure(error);
}
