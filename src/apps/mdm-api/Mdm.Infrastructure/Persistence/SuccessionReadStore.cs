using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Successions;
using Mdm.Domain.Geography.Successions;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Lectura de las sucesiones, sin rastreo. Las direcciones afectadas salen de las sedes y las ubicaciones que apuntan a un lugar que cambia: el
/// filtro global las acota al tenant de la petición. Una que ya se corrigió deja de salir.
/// </summary>
internal sealed class SuccessionReadStore(MdmDbContext dbContext, BusinessClock clock) : ISuccessionReadStore
{
    private static readonly string[] IgnoredFilters = [MdmDbContext.TenantFilter];
    private static readonly byte Predecessor = (byte)ParticipantRole.Predecessor.Id;
    private static readonly byte Successor = (byte)ParticipantRole.Successor.Id;
    private static readonly byte Merge = (byte)SuccessionType.Merge.Id;
    private static readonly byte Rejected = (byte)SuccessionStatus.Rejected.Id;

    public async Task<StorePage<SuccessionSummaryDto, SuccessionPosition>> ListAsync(SuccessionFilter filter, StoreSlice<SuccessionPosition> slice, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(slice);
        var query = Filter(filter);
        if (slice.After is { } after)
        {
            var (day, id) = after;
            query = query.Where(s => s.EffectiveOn < day || (s.EffectiveOn == day && s.Id.CompareTo(id) > 0));
        }

        var rows = await query.Include(s => s.Participants).OrderByDescending(s => s.EffectiveOn).ThenBy(s => s.Id).Take(slice.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(slice.Take).ToList();
        var ids = page.Select(s => s.Id).ToArray();
        var counts = await Affected().Where(a => ids.Contains(a.SuccessionId))
            .GroupBy(a => a.SuccessionId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct).ConfigureAwait(false);
        var last = rows.Count > slice.Take ? new SuccessionPosition(page[^1].EffectiveOn, page[^1].Id) : null;
        return new StorePage<SuccessionSummaryDto, SuccessionPosition>([.. page.Select(s => ToSummary(s, counts.GetValueOrDefault(s.Id)))], last);
    }

    private IQueryable<SuccessionRecord> Filter(SuccessionFilter filter)
    {
        var (status, type) = ((byte?)filter.Status?.Id, (byte?)filter.Type?.Id);
        var (from, to) = (filter.EffectiveFrom, filter.EffectiveTo);
        var query = dbContext.Successions.AsNoTracking()
            .Where(s => (status == null || s.StatusId == status) && (type == null || s.TypeId == type))
            .Where(s => (from == null || s.EffectiveOn >= from) && (to == null || s.EffectiveOn <= to));
        return filter.PlaceId is { } place ? query.Where(s => s.Participants.Any(p => p.GeoPlaceId == place)) : query;
    }

    public async Task<SuccessionDto?> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await dbContext.Successions.AsNoTracking().Include(s => s.Participants).FirstOrDefaultAsync(s => s.Id == id, ct).ConfigureAwait(false);
        if (row is null)
        {
            return null;
        }

        var ids = row.Participants.Select(p => p.GeoPlaceId).ToArray();
        var places = await dbContext.GeoPlaces.AsNoTracking().Where(p => ids.Contains(p.Id)).ToListAsync(ct).ConfigureAwait(false);
        var tree = await PlaceTree.LoadAsync(dbContext, places, clock.Today, ct).ConfigureAwait(false);
        var refs = places.ToDictionary(p => p.Id, p => tree.NodeOf(p).Self);
        return new SuccessionDto(ToSummary(row, await Affected().CountAsync(a => a.SuccessionId == id, ct).ConfigureAwait(false)))
        {
            Note = row.Note,
            Participants = [.. row.Participants.OrderBy(p => p.Position).Select(p => ToParticipant(p, refs[p.GeoPlaceId]))],
            ProposedAt = row.ProposedAt,
            ProposedBy = row.ProposedBy,
            DecidedAt = row.DecidedAt,
            DecidedBy = row.DecidedBy,
            DecisionReason = row.DecisionReason,
        };
    }

    public Task<bool> ExistsAsync(Guid id, CancellationToken ct) => dbContext.Successions.AsNoTracking().AnyAsync(s => s.Id == id, ct);

    public async Task<StorePage<AffectedAddressDto, AddressPosition>> ListAffectedAsync(
        (Guid SuccessionId, AddressReviewStatus? Status) filter, StoreSlice<AddressPosition> slice, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(slice);
        var after = slice.After?.ReviewId;
        var rows = await Reviewed(filter.SuccessionId, filter.Status).Where(a => after == null || a.OwnerId.CompareTo(after.Value) > 0)
            .OrderBy(a => a.OwnerId).Take(slice.Take + 1).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(slice.Take).ToList();
        var candidates = await CandidatesAsync(filter.SuccessionId, ct).ConfigureAwait(false);
        return new StorePage<AffectedAddressDto, AddressPosition>(
            [.. page.Select(a => ToAddress(a, candidates))], rows.Count > slice.Take ? new AddressPosition(page[^1].OwnerId) : null);
    }

    public async Task<AffectedAddressDto?> FindAffectedAsync(Guid successionId, Guid reviewId, CancellationToken ct)
    {
        var row = await Reviewed(successionId, null).FirstOrDefaultAsync(a => a.OwnerId == reviewId, ct).ConfigureAwait(false);
        return row is null ? null : ToAddress(row, await CandidatesAsync(successionId, ct).ConfigureAwait(false));
    }

    public async Task<(int Own, int Others)> CountAffectedAsync(Guid successionId, CancellationToken ct)
    {
        var own = await Affected().CountAsync(a => a.SuccessionId == successionId, ct).ConfigureAwait(false);
        // Solo el número: qué direcciones son, lo ve su dueño.
        var all = await Affected().IgnoreQueryFilters(IgnoredFilters).CountAsync(a => a.SuccessionId == successionId, ct).ConfigureAwait(false);
        return (own, all - own);
    }

    /// <summary>
    /// Las sedes y las ubicaciones que apuntan a un lugar que cede o deja de existir. No cuenta el que absorbe a otros, ni una sede o una
    /// ubicación a la que se le puso el lugar después de que cambiara (G-768, G-814). Si no se sabe cuándo se le puso, cuenta, salvo la ubicación
    /// que se creó después. Si el lugar dejó de
    /// existir, cuentan todas: una dirección validada justo antes de aplicarse el cambio se guarda justo después, y nada más la señalaría. Una
    /// sede que usa una ubicación no sale: la dirección es la de la ubicación.
    /// </summary>
    private IQueryable<AffectedRow> Affected()
    {
        var changing = Changing();
        var sites =
            from p in changing
            from e in dbContext.Establishments
            where e.GeoPlaceId == p.PlaceId && !e.IsClosed && (p.Since == null || e.PlacedAt == null || e.PlacedAt < p.Since)
            select new AffectedRow { SuccessionId = p.SuccessionId, OwnerId = e.Id, PartyId = e.PartyId, Code = e.Code, PlaceId = p.PlaceId };
        var locations =
            from p in changing
            from l in dbContext.Locations
            where l.GeoPlaceId == p.PlaceId && (p.Since == null || (l.PlacedAt ?? l.CreatedAt) < p.Since)
            select new AffectedRow { SuccessionId = p.SuccessionId, OwnerId = l.Id, PartyId = null, Code = l.Code, PlaceId = p.PlaceId };
        return sites.Concat(locations);
    }

    /// <summary>Los lugares que ceden o dejan de existir. <c>Since</c>, desde cuándo una dirección nueva ya no cuenta; nulo, cuentan todas.</summary>
    private IQueryable<ChangingPlace> Changing() => dbContext.SuccessionParticipants.AsNoTracking()
        .Where(p => p.RoleId == Predecessor && p.Succession.StatusId != Rejected && !(p.Succession.TypeId == Merge && p.ContinuesAfter == true))
        .Select(p => new ChangingPlace { SuccessionId = p.SuccessionId, PlaceId = p.GeoPlaceId, Since = p.ContinuesAfter == false ? null : p.AppliedAt });

    private IQueryable<ReviewedRow> Reviewed(Guid successionId, AddressReviewStatus? status)
    {
        var rows =
            from a in Affected().Where(a => a.SuccessionId == successionId)
            join r in dbContext.SuccessionAddressReviews.AsNoTracking() on new { a.SuccessionId, a.OwnerId } equals new { r.SuccessionId, r.OwnerId } into reviews
            from r in reviews.DefaultIfEmpty()
            select new ReviewedRow { OwnerId = a.OwnerId, PartyId = a.PartyId, Code = a.Code, PlaceId = a.PlaceId, Review = r };
        if (status is null)
        {
            return rows;
        }

        var decision = (byte)status.Id;
        return decision == AddressReviewStatus.Pending.Id ? rows.Where(r => r.Review == null) : rows.Where(r => r.Review!.DecisionId == decision);
    }

    /// <summary>A dónde puede ir una dirección: a los lugares que quedan.</summary>
    private Task<List<Guid>> CandidatesAsync(Guid successionId, CancellationToken ct) => dbContext.SuccessionParticipants.AsNoTracking()
        .Where(p => p.SuccessionId == successionId && (p.RoleId == Successor || p.ContinuesAfter == true))
        .OrderBy(p => p.Position).Select(p => p.GeoPlaceId).ToListAsync(ct);

    private static AffectedAddressDto ToAddress(ReviewedRow row, IReadOnlyList<Guid> candidates)
    {
        var (isSite, review) = (row.PartyId is not null, row.Review ?? new SuccessionAddressReviewRecord());
        return new AffectedAddressDto(
            row.OwnerId,
            (isSite ? AddressOwnerType.Establishment : AddressOwnerType.Location).Name,
            row.PlaceId,
            candidates,
            ReferenceNames.Of<AddressReviewStatus>(review.DecisionId))
        {
            PartyId = row.PartyId,
            EstablishmentId = isSite ? row.OwnerId : null,
            LocationId = isSite ? null : row.OwnerId,
            Code = row.Code,
            TargetPlaceId = review.TargetPlaceId,
            ResolvedAt = row.Review?.ResolvedAt,
            ResolvedBy = row.Review?.ResolvedBy,
            Reason = review.Reason,
            Version = row.Review is null ? 1 : 2,
        };
    }

    private static SuccessionSummaryDto ToSummary(SuccessionRecord row, int affected) =>
        new(row.Id, ReferenceNames.Of<SuccessionType>(row.TypeId), ReferenceNames.Of<SuccessionStatus>(row.StatusId), row.LegalAct, row.EffectiveOn)
        {
            ParticipantCount = row.Participants.Count,
            AppliedParticipantCount = row.Participants.Count(p => p.AppliedAt is not null),
            AffectedAddressCount = affected,
            Version = row.Version,
        };

    private static ParticipantDto ToParticipant(SuccessionParticipantRecord row, PlaceRefDto place) => new(row.Id, place, ReferenceNames.Of<ParticipantRole>(row.RoleId))
    {
        Continues = row.ContinuesAfter,
        NewParentId = row.NewParentId,
        NewCode = row.NewCodeValue is null ? null : new CodeRefDto(row.NewSchemeCode!, row.NewCodeValue),
        NewOfficialName = row.NewOfficialName,
        AppliedAt = row.AppliedAt,
        Attempts = row.Attempts,
        FailedAt = row.FailedAt,
        FailureReason = row.FailureReason,
    };

    private sealed class ChangingPlace
    {
        public required Guid SuccessionId { get; init; }

        public required Guid PlaceId { get; init; }

        public required DateTimeOffset? Since { get; init; }
    }

    private sealed class AffectedRow
    {
        public Guid SuccessionId { get; init; }

        public Guid OwnerId { get; init; }

        public Guid? PartyId { get; init; }

        public string Code { get; init; } = string.Empty;

        public Guid PlaceId { get; init; }
    }

    private sealed class ReviewedRow
    {
        public Guid OwnerId { get; init; }

        public Guid? PartyId { get; init; }

        public string Code { get; init; } = string.Empty;

        public Guid PlaceId { get; init; }

        public SuccessionAddressReviewRecord? Review { get; init; }
    }
}
