using MediatR;
using Mdm.Application.Parties;

namespace Mdm.Presentation.Endpoints.Parties;

/// <summary>Parámetros comunes de un endpoint de Party, agrupados para <c>[AsParameters]</c>.</summary>
public readonly record struct PartyCall(Guid PartyId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Parámetros de un endpoint sobre una parte de la Party: identificador, rol, clasificación o sede.</summary>
public readonly record struct PartyPartCall(Guid PartyId, Guid PartId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Ubicación de la Party (D-1057). Se rechaza mientras MDM no guarde los lugares.</summary>
public sealed record LocationRequest(string? CountryCode, Guid? PlaceId);

/// <summary>P-02.</summary>
public sealed record RegisterPartyRequest(string? Type, string? Code, string? LegalName)
{
    public string? TradeName { get; init; }

    public IdentifierInput? PrimaryIdentifier { get; init; }

    public IReadOnlyList<RoleInput>? Roles { get; init; }

    public LocationRequest? Location { get; init; }
}

/// <summary>P-04.</summary>
public sealed record RenamePartyRequest(string? LegalName, string? TradeName, LocationRequest? Location);

/// <summary>P-09.</summary>
public sealed record AddIdentifierRequest(string? CountryCode, string? SchemeCode, string? Value)
{
    public DateOnly? ValidFrom { get; init; }

    public bool IsPrimary { get; init; }

    public bool ReplacesPrimary { get; init; }
}

/// <summary>P-30.</summary>
public sealed record ClassifyPartyRequest(string? SchemeCode, string? Value, DateOnly? ValidFrom, bool ReplacesCurrent);

/// <summary>P-10, P-15 y P-31.</summary>
public sealed record EndValidityRequest(DateOnly? ValidTo, string? Reason);

/// <summary>P-18 y P-19; el código solo cuenta al abrir.</summary>
public sealed record EstablishmentRequest(string? Code, string? KindCode, string? Name, AddressInput? Address)
{
    /// <summary>Su ubicación, en lugar de <c>Address</c>.</summary>
    public Guid? LocationId { get; init; }

    public string? TaxEstablishmentCode { get; init; }

    public bool IsPrincipal { get; init; }

    public IReadOnlyList<PurposeInput>? Purposes { get; init; }

    internal EstablishmentInput ToInput() => new(KindCode, Name, Address)
    {
        LocationId = LocationId,
        TaxEstablishmentCode = TaxEstablishmentCode,
        IsPrincipal = IsPrincipal,
        Purposes = Purposes,
    };
}

/// <summary>P-02: además del id y la versión, la ubicación, siempre nula por ahora.</summary>
public sealed record PartyCreatedResponse(Guid Id, long Version, object? Location);

/// <summary>Colección sin paginar.</summary>
public sealed record ItemsResponse<T>(IReadOnlyList<T> Items);

/// <summary>Página por cursor (ADR-0261).</summary>
public sealed record CursorResponse<T>(IReadOnlyList<T> Items, string? NextCursor, bool HasMore);
