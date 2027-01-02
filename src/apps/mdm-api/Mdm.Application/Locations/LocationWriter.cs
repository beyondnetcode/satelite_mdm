namespace Mdm.Application.Locations;

using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;

/// <summary>Lo creado o cambiado y la nueva versión de la ubicación.</summary>
public sealed record LocationWritten(Guid Id, long Version);

/// <summary>Qué ubicación se escribe, con qué versión la vio el cliente y qué asiento deja.</summary>
internal sealed record LocationWrite(Guid LocationId, long ExpectedVersion, string AuditAction)
{
    public string? Reason { get; init; }

    /// <summary>Identificador que nombra la ruta: si no existe es un 404, antes que la versión.</summary>
    public Guid? IdentifierId { get; init; }

    /// <summary>Datos que se escriben: hay que saber qué dice Geografía y qué ubicación la contiene.</summary>
    public LocationInput? Input { get; init; }

    public (LocationIdentifierKey Key, Validity Validity)? Identifier { get; init; }
}

/// <summary>
/// Secuencia común de las escrituras de una ubicación: existe (404), la versión coincide (412), los catálogos (422) y el estado (409)
/// lo permiten. Una que falla no guarda nada ni deja asiento.
/// </summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa y cuándo.
internal sealed class LocationWriter(ILocationRepository locations, IAddressReadStore addresses, IUnitOfWork unitOfWork, RequestAudit audit, BusinessClock clock)
#pragma warning restore S107
{
    public DateOnly Today => clock.Today;

    public Task<Result<LocationWritten>> WriteAsync(LocationWrite write, Func<Location, LocationOperation, Result> change, CancellationToken ct) =>
        WriteAsync(
            write,
            (location, operation) =>
            {
                var outcome = change(location, operation);
                return outcome.IsFailure ? Result<Guid>.Failure(outcome.Error) : Result<Guid>.Success(write.IdentifierId ?? write.LocationId);
            },
            ct);

    public async Task<Result<LocationWritten>> WriteAsync(LocationWrite write, Func<Location, LocationOperation, Result<Guid>> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var location = await locations.GetAsync(write.LocationId, ct).ConfigureAwait(false);
        if (CheckBefore(location, write) is { } error)
        {
            return Fail(error);
        }

        if (write.Identifier is null)
        {
            return await ApplyAsync(location!, (write, actor.Value), change, ct).ConfigureAwait(false);
        }

        // Desde antes de buscar uno igual hasta guardar el nuevo.
        var turn = await locations.LockIdentifiersAsync(ct).ConfigureAwait(false);
        await using (turn.ConfigureAwait(false))
        {
            return await ApplyAsync(location!, (write, actor.Value), change, ct).ConfigureAwait(false);
        }
    }

#pragma warning disable S107 // La ubicación, qué se escribe y quién, el cambio y la cancelación.
    private async Task<Result<LocationWritten>> ApplyAsync(
        Location location, (LocationWrite Write, ActorId Actor) request, Func<Location, LocationOperation, Result<Guid>> change, CancellationToken ct)
#pragma warning restore S107
    {
        var (write, actor) = request;
        var facts = await FactsOfAsync(write.Input, ct).ConfigureAwait(false) with
        {
            IdentifierTaken = write.Identifier is var (key, validity) && await locations.IdentifierExistsAsync(key, validity, ct).ConfigureAwait(false),
            ExternalSystem = write.Identifier?.Key.ExternalSystemId is { } system ? await locations.FindExternalSystemAsync(system, ct).ConfigureAwait(false) : null,
        };
        var outcome = change(location, await OperationAsync(actor, facts, ct).ConfigureAwait(false));
        if (outcome.IsFailure)
        {
            return Fail(outcome.Error);
        }

        await locations.UpdateAsync(location, ct).ConfigureAwait(false);
        var part = outcome.Value == write.LocationId ? (Guid?)null : outcome.Value;
        audit.Record(new AuditEntry(write.AuditAction, write.LocationId, part, actor.GetValue(), write.Reason));
        return await SaveAsync(new LocationWritten(outcome.Value, location.Version), ct).ConfigureAwait(false);
    }

    /// <summary>Alta: no hay versión que comprobar.</summary>
    public async Task<Result<LocationWritten>> RegisterAsync(Code code, LocationInput input, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var facts = await FactsOfAsync(input, ct).ConfigureAwait(false) with { CodeTaken = await locations.CodeExistsAsync(code, ct).ConfigureAwait(false) };
        var registered = Location.Register(code, DataOf(input), await OperationAsync(actor.Value, facts, ct).ConfigureAwait(false));
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        var location = registered.Value;
        await locations.AddAsync(location, ct).ConfigureAwait(false);
        audit.Record(new AuditEntry(AuditActions.LocationRegistered, location.LocationId, null, actor.Value.GetValue(), null));
        return await SaveAsync(new LocationWritten(location.LocationId, location.Version), ct).ConfigureAwait(false);
    }

    public LocationData DataOf(LocationInput input) => input.ToData(Today, clock.UtcNow);

    private static string? CheckBefore(Location? location, LocationWrite write)
    {
        if (location is null || (write.IdentifierId is { } id && location.FindIdentifier(id) is null))
        {
            return LocationErrors.NotFound;
        }

        return location.Version == write.ExpectedVersion ? null : ApplicationErrors.VersionMismatch;
    }

    private async Task<LocationFacts> FactsOfAsync(LocationInput? input, CancellationToken ct)
    {
        if (input is null)
        {
            return new LocationFacts();
        }

        var geography = await addresses.DescribeAsync(new AddressLookup(input.CountryCode ?? string.Empty, input.GeoPlaceId, Today), ct).ConfigureAwait(false);
        return new LocationFacts
        {
            Address = input.FactsOf(geography),
            ParentChain = input.ParentLocationId is { } parent ? await locations.ChainOfAsync(parent, ct).ConfigureAwait(false) : [],
        };
    }

    private async Task<LocationOperation> OperationAsync(ActorId actor, LocationFacts facts, CancellationToken ct) =>
        new(actor, Today, await locations.GetCatalogsAsync(ct).ConfigureAwait(false), facts);

    private async Task<Result<LocationWritten>> SaveAsync(LocationWritten written, CancellationToken ct)
    {
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<LocationWritten>.Success(written);
    }

    private static Result<LocationWritten> Fail(string error) => Result<LocationWritten>.Failure(error);
}
