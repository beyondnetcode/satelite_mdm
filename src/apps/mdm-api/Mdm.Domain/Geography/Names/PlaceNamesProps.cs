namespace Mdm.Domain.Geography.Names;

/// <summary>Los nombres del lugar, inmutables: cada cambio produce una copia. El lugar, su tipo y su estado no cambian aquí.</summary>
public sealed record PlaceNamesProps : IProps
{
    public required Guid PlaceId { get; init; }

    public required PlaceType Type { get; init; }

    public required PlaceStatus Status { get; init; }

    public required string OfficialName { get; init; }

    public required IReadOnlyList<PlaceNameEntry> Names { get; init; }

    object ICloneable.Clone() => this with { };

    internal static PlaceNamesProps From(PlaceNamesState state) => new()
    {
        PlaceId = state.PlaceId,
        Type = state.Type,
        Status = state.Status,
        OfficialName = state.OfficialName,
        Names = state.Names,
    };
}
