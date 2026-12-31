using Mdm.Application.Common;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// De quién colgaba, en una fecha pasada, cada lugar que una sucesión cambió de padre después (D-104). Solo cambia de padre un lugar sin
/// hijos (<c>SuccessionRules</c>), así que la ruta de los demás es la de siempre y basta con conocer los que se movieron.
/// </summary>
internal sealed class FormerParents
{
    private static readonly FormerParents None = new([]);

    private readonly Dictionary<Guid, (Guid ParentId, string Path)> _then;

    private FormerParents(Dictionary<Guid, (Guid ParentId, string Path)> then) => _then = then;

    /// <summary>Los lugares que ese día tenían otro padre.</summary>
    public Guid[] Ids => [.. _then.Keys];

    public static async Task<FormerParents> LoadAsync(MdmDbContext db, DateOnly day, CancellationToken ct)
    {
        if (day >= BusinessClock.PlatformToday(TimeProvider.System))
        {
            return None;
        }

        var moves = await db.SuccessionParticipants.AsNoTracking()
            .Where(p => p.PreviousParentId != null && p.Succession.EffectiveOn > day)
            .OrderBy(p => p.AppliedAt)
            .Select(p => new
            {
                p.GeoPlaceId,
                ParentId = p.PreviousParentId!.Value,
                Segment = db.GeoPlaces.Where(g => g.Id == p.GeoPlaceId).Select(g => g.PathSegment).First(),
                ParentPath = db.GeoPlaces.Where(g => g.Id == p.PreviousParentId).Select(g => g.Path).First(),
            })
            .ToListAsync(ct).ConfigureAwait(false);

        // El primer cambio posterior a la fecha es el que dice de dónde salió.
        var first = moves.GroupBy(m => m.GeoPlaceId).ToDictionary(g => g.Key, g => g.First());
        return new FormerParents(first.ToDictionary(m => m.Key, m => (m.Value.ParentId, PathOf(m.Key))));

        // El padre de entonces también pudo cambiar de sitio después.
        string PathOf(Guid id) => first[id] is var move && first.ContainsKey(move.ParentId)
            ? $"{PathOf(move.ParentId)}/{move.Segment}"
            : $"{move.ParentPath}/{move.Segment}";
    }

    public Guid? ParentOf(GeoPlaceRecord place) => _then.TryGetValue(place.Id, out var then) ? then.ParentId : place.ParentId;

    public string PathOf(GeoPlaceRecord place) => _then.TryGetValue(place.Id, out var then) ? then.Path : place.Path;

    public Guid[] ChildrenOf(Guid parentId) => [.. _then.Where(t => t.Value.ParentId == parentId).Select(t => t.Key)];

    public Guid[] Under(string pathPrefix) => [.. _then.Where(t => t.Value.Path.StartsWith(pathPrefix, StringComparison.Ordinal)).Select(t => t.Key)];

    /// <summary>Los que se movieron y ese día estaban en una de estas rutas.</summary>
    public Guid[] At(IReadOnlyCollection<string> paths) => [.. _then.Where(t => paths.Contains(t.Value.Path)).Select(t => t.Key)];
}
