namespace Mdm.Domain.Geography.PostalZones;

/// <summary>Estado de la zona, inmutable: cada cambio produce una copia. País y código no cambian nunca.</summary>
public sealed record PostalZoneProps : IProps
{
    public required Guid Id { get; init; }

    public required string CountryCode { get; init; }

    public required PostalCode Code { get; init; }

    public required CoveredPlaces Places { get; init; }

    public required SourceReference Source { get; init; }

    public required ValidityPeriod Validity { get; init; }

    object ICloneable.Clone() => this with { };

    internal static PostalZoneProps From(PostalZoneState state) => new()
    {
        Id = state.Id,
        CountryCode = state.CountryCode,
        Code = PostalCode.Create(state.Code),
        Places = CoveredPlaces.Create(state.PlaceIds),
        Source = SourceReference.Create(state.SourceCode, state.SourceVersion),
        Validity = ValidityPeriod.Create(new Validity(state.ValidFrom, state.ValidTo)),
    };
}
