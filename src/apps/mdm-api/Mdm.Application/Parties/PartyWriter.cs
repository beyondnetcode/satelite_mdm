namespace Mdm.Application.Parties;

using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Lo creado o cambiado y la nueva versión de la Party.</summary>
public sealed record PartyWritten(Guid Id, long Version);

/// <summary>Qué Party se escribe, con qué versión la vio el cliente y qué asiento deja en la pista de auditoría.</summary>
internal sealed record PartyWrite(Guid PartyId, long ExpectedVersion, string AuditAction)
{
    public string? Reason { get; init; }

    /// <summary>Parte de la Party que nombra la ruta; nula si la escritura es de la propia Party o crea la parte.</summary>
    public Guid? PartId { get; init; }

    /// <summary>Comprobaciones previas a la versión: que la parte exista (404) y las fechas que dependen de ella (400). Aún no hay hechos, solo catálogos.</summary>
    public Func<Party, PartyOperation, string?> Locate { get; init; } = (_, _) => null;

    /// <summary>Identificador que se quiere añadir: hay que saber si otra Party ya lo tiene.</summary>
    public IdentifierKey? Identifier { get; init; }

    /// <summary>Empresa del grupo ante la que valdría el rol.</summary>
    public Guid? CompanyPartyId { get; init; }

    /// <summary>Dirección que se escribe: hay que saber qué dice Geografía de su país y de su lugar.</summary>
    public AddressInput? Address { get; init; }

    /// <summary>Ubicación que usaría la sede o el lugar de llenado: hay que saber si existe y si admite usos nuevos.</summary>
    public Guid? LocationId { get; init; }

    /// <summary>Unidad de negocio que se asigna: hay que saber si existe y si está activa.</summary>
    public string? BusinessUnitCode { get; init; }

    /// <summary>Sistemas que usaría la unidad: hay que saber qué dice de ellos el catálogo del tenant.</summary>
    public IReadOnlyCollection<string> SystemCodes { get; init; } = [];
}

/// <summary>
/// Secuencia común de las escrituras de Party, en el orden del contrato (§2.2): la Party y su parte existen (404), la versión
/// coincide (412), los catálogos (422) y el estado (409) lo permiten. Una que falla no guarda nada ni deja asiento.
/// </summary>
#pragma warning disable S107 // Dependencias inyectadas: dónde se guarda, quién actúa y cuándo.
internal sealed class PartyWriter(IPartyRepository parties, IAddressReadStore addresses, IUnitOfWork unitOfWork, RequestAudit audit, BusinessClock clock)
#pragma warning restore S107
{
    public Task<Result<PartyWritten>> WriteAsync(PartyWrite write, Func<Party, PartyOperation, Result> change, CancellationToken ct) =>
        WriteAsync(
            write,
            (party, operation) =>
            {
                var outcome = change(party, operation);
                return outcome.IsFailure ? Result<Guid>.Failure(outcome.Error) : Result<Guid>.Success(write.PartId ?? write.PartyId);
            },
            ct);

    public async Task<Result<PartyWritten>> WriteAsync(PartyWrite write, Func<Party, PartyOperation, Result<Guid>> change, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var party = await parties.GetAsync(write.PartyId, ct).ConfigureAwait(false);
        if (party is null)
        {
            return Fail(PartyErrors.NotFound);
        }

        var operation = await OperationAsync(actor.Value, new PartyFacts(), ct).ConfigureAwait(false);
        var error = write.Locate(party, operation) ?? (party.Version == write.ExpectedVersion ? null : ApplicationErrors.VersionMismatch);
        if (error is not null)
        {
            return Fail(error);
        }

        var outcome = change(party, operation with { Facts = await FactsAsync(write, ct).ConfigureAwait(false) });
        if (outcome.IsFailure)
        {
            return Fail(outcome.Error);
        }

        await parties.UpdateAsync(party, ct).ConfigureAwait(false);
        var part = outcome.Value == write.PartyId ? (Guid?)null : outcome.Value;
        audit.Record(new AuditEntry(write.AuditAction, write.PartyId, part, actor.Value.GetValue(), write.Reason));
        return await SaveAsync(new PartyWritten(outcome.Value, party.Version), ct).ConfigureAwait(false);
    }

    /// <summary>Alta: no hay versión que comprobar porque crea el agregado.</summary>
    public async Task<Result<PartyWritten>> RegisterAsync(Func<DateOnly, NewParty> read, CancellationToken ct)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var data = read(clock.Today);
        var facts = new PartyFacts
        {
            CodeTaken = await parties.CodeExistsAsync(data.Code, ct).ConfigureAwait(false),
            IdentifierTaken = await parties.IdentifierExistsAsync(data.Identifier.Key, ct).ConfigureAwait(false),
            InternalCompanies = await CompaniesAsync([.. data.Roles.Select(r => r.CompanyPartyId).OfType<Guid>().Distinct()], ct).ConfigureAwait(false),
        };
        var registered = Party.Register(data, await OperationAsync(actor.Value, facts, ct).ConfigureAwait(false));
        if (registered.IsFailure)
        {
            return Fail(registered.Error);
        }

        var party = registered.Value;
        await parties.AddAsync(party, ct).ConfigureAwait(false);
        audit.Record(new AuditEntry(AuditActions.PartyRegistered, party.PartyId, null, actor.Value.GetValue(), null));
        return await SaveAsync(new PartyWritten(party.PartyId, party.Version), ct).ConfigureAwait(false);
    }

    public DateOnly Today => clock.Today;

    /// <summary>Lo que solo la base sabe de lo que nombra la escritura.</summary>
    private async Task<PartyFacts> FactsAsync(PartyWrite write, CancellationToken ct) => new()
    {
        IdentifierTaken = write.Identifier is not null && await parties.IdentifierExistsAsync(write.Identifier, ct).ConfigureAwait(false),
        InternalCompanies = await CompaniesAsync(write.CompanyPartyId is { } id ? [id] : [], ct).ConfigureAwait(false),
        Address = write.Address is { } address ? await AddressFactsAsync(address, ct).ConfigureAwait(false) : new AddressFacts(),
        Location = write.LocationId is { } locationId ? await parties.FindLocationAsync(locationId, Today, ct).ConfigureAwait(false) : null,
        BusinessUnitIsActive = write.BusinessUnitCode is { } unit ? await parties.IsBusinessUnitActiveAsync(unit, ct).ConfigureAwait(false) : null,
        Systems = write.SystemCodes.Count == 0
            ? new Dictionary<string, AssignableSystem>()
            : await parties.FindSystemsAsync(write.SystemCodes, ct).ConfigureAwait(false),
    };

    private Task<IReadOnlySet<Guid>> CompaniesAsync(IReadOnlyCollection<Guid> ids, CancellationToken ct) =>
        parties.CurrentCompaniesAsync(ids, Today, ct);

    private async Task<AddressFacts> AddressFactsAsync(AddressInput address, CancellationToken ct) => AddressTexts.FactsOf(
        address,
        await addresses.DescribeAsync(new AddressLookup(address.CountryCode ?? string.Empty, address.GeoPlaceId, Today), ct).ConfigureAwait(false));

    private async Task<PartyOperation> OperationAsync(ActorId actor, PartyFacts facts, CancellationToken ct) =>
        new(actor, Today, await parties.GetCatalogsAsync(ct).ConfigureAwait(false), facts) { Now = clock.UtcNow };

    private async Task<Result<PartyWritten>> SaveAsync(PartyWritten written, CancellationToken ct)
    {
        var saved = await unitOfWork.TrySaveAsync(ct).ConfigureAwait(false);
        return saved.IsFailure ? Fail(saved.Error) : Result<PartyWritten>.Success(written);
    }

    private static Result<PartyWritten> Fail(string error) => Result<PartyWritten>.Failure(error);
}
