using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Successions;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Mdm.Infrastructure.Successions;

/// <summary>Sección <c>GeoSuccessions</c>.</summary>
public sealed class SuccessionOptions
{
    public const string Section = "GeoSuccessions";

    /// <summary>¿Aplica esta réplica las sucesiones aprobadas? Sin ella, esperan.</summary>
    public bool WorkerEnabled { get; set; } = true;
}

/// <summary>
/// Aplica las sucesiones aprobadas desde su fecha de efecto: un lugar por transacción, con su avance, así que se puede cortar y repetir. No toca
/// ninguna dirección de un tenant: el contexto solo admite aquí filas de la plataforma. Solo trabaja la réplica que tiene el
/// <see cref="SessionLock"/>.
/// </summary>
public sealed partial class SuccessionProcessor(IServiceScopeFactory scopes, TimeProvider clock, ILogger<SuccessionProcessor> logger)
{
    private const string Unexpected = "server.unexpected_error";

    private static readonly byte Approved = (byte)SuccessionStatus.Approved.Id;

    /// <summary>Aplica un lugar; falso si no hay ninguno, si lo lleva otra réplica o si falló y conviene esperar.</summary>
    public async Task<bool> ProcessNextAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<MdmDbContext>();
        context.EnablePlatformWrites();
        await using var turn = await SessionLock.TryAcquireAsync(context, SessionLock.Successions, ct).ConfigureAwait(false);
        if (turn is null)
        {
            return false;
        }

        var today = BusinessClock.PlatformToday(clock);
        var next = await context.SuccessionParticipants.AsNoTracking()
            .Where(p => p.Succession.StatusId == Approved && p.Succession.EffectiveOn <= today && p.AppliedAt == null && p.FailedAt == null)
            .OrderBy(p => p.Attempts).ThenBy(p => p.Succession.EffectiveOn).ThenBy(p => p.SuccessionId).ThenBy(p => p.Position)
            .Select(p => new { p.SuccessionId, p.Id }).FirstOrDefaultAsync(ct).ConfigureAwait(false);
        return next is not null && await ApplyAsync(context, (next.SuccessionId, next.Id), ct).ConfigureAwait(false);
    }

    private async Task<bool> ApplyAsync(MdmDbContext context, (Guid Succession, Guid Participant) target, CancellationToken ct)
    {
        (string Reason, bool IsFinal) failure;
        try
        {
            if (await TryApplyAsync(context, target, ct).ConfigureAwait(false) is not { } reason)
            {
                LogApplied(target.Participant, target.Succession);
                return true;
            }

            // Una regla que no se cumple da lo mismo mañana: la mira una persona.
            failure = (reason, true);
        }
        catch (DbUpdateException ex)
        {
            LogRejected(target.Participant, target.Succession, ex);
            var isDuplicate = SqlServerErrors.TryGetUniqueViolation(ex, out var constraint);
            failure = isDuplicate && constraint == CodeOwner ? (SuccessionErrors.CodeDuplicate, true) : (Unexpected, false);
        }

        context.ChangeTracker.Clear();
        await RecordFailureAsync(context, target, failure, ct).ConfigureAwait(false);
        return failure.IsFinal;
    }

    private const string CodeOwner = "UX_OfficialCodes_SchemeId_Value";

    /// <summary>El lugar, su evento y su avance, en un solo guardado; devuelve por qué no se puede, si no se puede.</summary>
    private static async Task<string?> TryApplyAsync(MdmDbContext context, (Guid Succession, Guid Participant) target, CancellationToken ct)
    {
        // Nadie registra, mueve ni desactiva un lugar entre la comprobación y el guardado.
        await using var turn = await SessionLock.WaitAsync(context, SessionLock.PlaceTree, ct).ConfigureAwait(false);
        var repository = new SuccessionRepository(context);
        var succession = (await repository.GetAsync(target.Succession, ct).ConfigureAwait(false))!;
        var participant = succession.State.Participants.Single(p => p.Id == target.Participant);
        var error = succession.CheckApply(participant, await repository.DescribeAsync(succession.State, ct).ConfigureAwait(false))
            ?? await new SuccessionApplier(context, succession).ApplyAsync(participant, ct).ConfigureAwait(false);
        if (error is not null)
        {
            return error;
        }

        succession.MarkApplied(participant.Id, OutboxCapture.Now());
        await repository.UpdateAsync(succession, ct).ConfigureAwait(false);
        await context.SaveChangesAsync(ct).ConfigureAwait(false);
        return null;
    }

#pragma warning disable S107 // Dónde, qué lugar, por qué y la cancelación.
    private static async Task RecordFailureAsync(MdmDbContext context, (Guid Succession, Guid Participant) target, (string Reason, bool IsFinal) failure, CancellationToken ct)
#pragma warning restore S107
    {
        var repository = new SuccessionRepository(context);
        var succession = (await repository.GetAsync(target.Succession, ct).ConfigureAwait(false))!;
        succession.MarkFailed(target.Participant, failure, OutboxCapture.Now());
        await repository.UpdateAsync(succession, ct).ConfigureAwait(false);
        await context.SaveChangesAsync(ct).ConfigureAwait(false);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Lugar {Participant} de la sucesión {Id} aplicado.")]
    private partial void LogApplied(Guid participant, Guid id);

    [LoggerMessage(Level = LogLevel.Warning, Message = "La base rechazó el lugar {Participant} de la sucesión {Id}.")]
    private partial void LogRejected(Guid participant, Guid id, Exception exception);
}

/// <summary>Cambia un lugar según su papel. Un sucesor y un predecesor que continúa siguen como estaban.</summary>
internal sealed class SuccessionApplier(MdmDbContext dbContext, Succession succession)
{
    private readonly (string Actor, DateTimeOffset At) _stamp = (succession.State.Decision!.DecidedBy, OutboxCapture.Now());

    public async Task<string?> ApplyAsync(SuccessionParticipant participant, CancellationToken ct)
    {
        if (participant.IsResult)
        {
            return null;
        }

        var place = (await PlaceWriting.FindAsync(dbContext, participant.PlaceId, ct).ConfigureAwait(false))!;
        if (participant.NewOfficialName is { } name)
        {
            return await RenameAsync(place, name, ct).ConfigureAwait(false);
        }

        if (participant.NewCode is { } code)
        {
            await RecodeAsync(place, code, ct).ConfigureAwait(false);
        }
        else if (participant.NewParentId is { } parentId)
        {
            var parent = await dbContext.GeoPlaces.AsNoTracking().SingleAsync(p => p.Id == parentId, ct).ConfigureAwait(false);
            var row = (await dbContext.SuccessionParticipants.FindAsync([participant.Id], ct).ConfigureAwait(false))!;
            row.PreviousParentId = place.ParentId;
            (place.ParentId, place.Path) = (parent.Id, $"{parent.Path}/{place.PathSegment}");
        }
        else
        {
            End(place);
        }

        (place.Version, place.UpdatedBy, place.UpdatedAt) = (place.Version + 1, _stamp.Actor, _stamp.At);
        return null;
    }

    private DateOnly LastDay => succession.State.EffectiveOn.AddDays(-1);

    private void End(GeoPlaceRecord place)
    {
        (place.StatusId, place.ValidTo) = ((byte)PlaceStatus.Historical.Id, LastDay);
        dbContext.AddRange(succession.ResultPlaceIds.Select(id => new GeoPlaceSuccessorRecord { GeoPlaceId = place.Id, SuccessorId = id }));
    }

    private async Task<string?> RenameAsync(GeoPlaceRecord place, string name, CancellationToken ct)
    {
        var names = PlaceWriting.NamesOf(place);
        var renamed = names.Rename(name, succession.State.EffectiveOn);
        if (renamed.IsFailure)
        {
            return renamed.Error;
        }

        await PlaceWriting.ApplyAsync(dbContext, (place, names), _stamp, ct).ConfigureAwait(false);
        return null;
    }

    /// <summary>El código anterior vence, pero sigue siendo suyo: quien lo busque llega al lugar. La ruta no cambia.</summary>
    private async Task RecodeAsync(GeoPlaceRecord place, SuccessionCode code, CancellationToken ct)
    {
        var open = place.Codes.Single(c => c.Scheme.Code == code.SchemeCode && c.ValidTo is null);
        open.ValidTo = open.ValidFrom > LastDay ? open.ValidFrom : LastDay;
        (open.UpdatedBy, open.UpdatedAt) = (_stamp.Actor, _stamp.At);
        var added = new OfficialCodeRecord
        {
            Id = Guid.NewGuid(),
            Value = code.Value,
            ValidFrom = succession.State.EffectiveOn,
            Scheme = open.Scheme,
            Source = await dbContext.SourceLicenses.SingleAsync(s => s.Code == PlaceNames.OwnSource, ct).ConfigureAwait(false),
            CreatedBy = _stamp.Actor,
            CreatedAt = _stamp.At,
        };
        place.Codes.Add(added);
        dbContext.Entry(added).State = EntityState.Added;
    }
}

/// <summary>Llama a <see cref="SuccessionProcessor"/> mientras haya trabajo. Lo aprobado para otro día se vuelve a mirar en cada vuelta.</summary>
public sealed partial class SuccessionWorker(SuccessionProcessor processor, TimeProvider clock, ILogger<SuccessionWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Idle = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan MaxDelay = TimeSpan.FromSeconds(60);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var delay = Idle;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                while (await processor.ProcessNextAsync(stoppingToken).ConfigureAwait(false))
                {
                    delay = Idle;
                }

                delay = Idle;
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                LogFailed(ex);
                delay = delay * 2 > MaxDelay ? MaxDelay : delay * 2;
            }

            await Task.Delay(delay, clock, stoppingToken).ConfigureAwait(false);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Falló la aplicación de las sucesiones; se reintentará.")]
    private partial void LogFailed(Exception exception);
}
