namespace Mdm.Application.Geography;

using Mdm.Application.Common;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>Lo que devuelve una escritura de Geografía: qué cambió y con qué versión queda.</summary>
public sealed record GeographyWritten(Guid Id, long Version);

/// <summary>Las fuentes que MDM conoce.</summary>
public interface ISourceCatalog
{
    Task<bool> ExistsAsync(string code, CancellationToken ct);
}

/// <summary>Lo común de toda escritura de Geografía: quién la hace, cuándo y su asiento, en la misma transacción que el cambio.</summary>
internal sealed class GeographyWriter(IUnitOfWork unitOfWork, RequestAudit audit, TimeProvider clock)
{
    /// <summary>Al milisegundo, como lo guarda la columna.</summary>
    public DateTimeOffset Now
    {
        get
        {
            var now = clock.GetUtcNow();
            return now.AddTicks(-(now.Ticks % TimeSpan.TicksPerMillisecond));
        }
    }

    public DateOnly Today => BusinessClock.Today(clock);

    public Result<ActorId> Actor() => audit.Actor();

    public async Task<Result<GeographyWritten>> CommitAsync(GeographyWritten written, (string Action, string Actor, string? Reason) entry, CancellationToken ct)
    {
        audit.Record(new AuditEntry(entry.Action, written.Id, null, entry.Actor, entry.Reason));
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<GeographyWritten>.Success(written);
    }

    public static Result<GeographyWritten> Fail(string error) => Result<GeographyWritten>.Failure(error);

    /// <summary>Sin espacios sobrantes; en blanco es no darlo.</summary>
    public static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    public static string? CheckReason(string? reason) => Clean(reason)?.Length > ReviewReason.MaxLength ? DomainErrors.Validation.ReasonTooLong : null;
}
