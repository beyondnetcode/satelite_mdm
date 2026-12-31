using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Successions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Successions;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de las sucesiones. Lee rastreado y confirma con la unidad de trabajo del alcance.</summary>
internal sealed class SuccessionRepository(MdmDbContext dbContext) : ISuccessionRepository
{
    private static readonly byte Historical = (byte)PlaceStatus.Historical.Id;
    private static readonly byte[] Open = [(byte)SuccessionStatus.Proposed.Id, (byte)SuccessionStatus.Approved.Id];

    public async Task<Succession?> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await FindAsync(id, ct).ConfigureAwait(false);
        return row is null ? null : Succession.Load(StateOf(row));
    }

    public async Task<SuccessionFacts> DescribeAsync(SuccessionState state, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(state);
        var ids = state.Participants.Select(p => p.PlaceId).Concat(state.Participants.Where(p => p.NewParentId is not null).Select(p => p.NewParentId!.Value)).Distinct().ToList();
        var parents = await dbContext.GeoPlaces.AsNoTracking().Where(p => ids.Contains(p.Id) && p.ParentId != null).Select(p => p.ParentId!.Value).ToListAsync(ct).ConfigureAwait(false);
        var known = ids.Union(parents).ToArray();
        var rows = await dbContext.GeoPlaces.AsNoTracking().Where(p => known.Contains(p.Id))
            .Select(p => new
            {
                Place = p,
                HasChildren = dbContext.GeoPlaces.Any(c => c.ParentId == p.Id && c.StatusId != Historical),
                HasDescendants = dbContext.GeoPlaces.Any(c => c.ParentId == p.Id),
                IsBusy = dbContext.SuccessionParticipants.Any(x => x.GeoPlaceId == p.Id && x.SuccessionId != state.Id && Open.Contains(x.Succession.StatusId)),
            })
            .ToListAsync(ct).ConfigureAwait(false);
        var codes = (await dbContext.OfficialCodes.AsNoTracking().Where(c => known.Contains(c.GeoPlaceId) && c.ValidTo == null)
            .Select(c => new { c.GeoPlaceId, Scheme = c.Scheme.Code, c.Value }).ToListAsync(ct).ConfigureAwait(false)).ToLookup(c => c.GeoPlaceId);
        var places = rows.ToDictionary(r => r.Place.Id, r => new PlaceFacts(
            r.Place.Id, DomainEnumeration.FromValue<PlaceType>(r.Place.TypeId)!, DomainEnumeration.FromValue<PlaceStatus>(r.Place.StatusId)!, r.Place.CountryPlaceId)
        {
            Level = r.Place.LevelOrder,
            ParentId = r.Place.ParentId,
            ValidFrom = r.Place.ValidFrom,
            HasChildren = r.HasChildren,
            HasDescendants = r.HasDescendants,
            IsInOpenSuccession = r.IsBusy,
            Codes = codes[r.Place.Id].ToDictionary(c => c.Scheme, c => c.Value),
        });
        return new SuccessionFacts(places, await DescribeCodeAsync(state.Participants.Select(p => p.NewCode).FirstOrDefault(c => c is not null), ct).ConfigureAwait(false));
    }

    public Task AddAsync(Succession succession, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(succession);
        ct.ThrowIfCancellationRequested();
        var state = succession.State;
        var row = new SuccessionRecord
        {
            Id = state.Id,
            TypeId = (byte)state.Type.Id,
            LegalAct = state.LegalAct,
            EffectiveOn = state.EffectiveOn,
            Note = state.Note,
            ProposedAt = state.ProposedAt,
            ProposedBy = state.ProposedBy,
            Participants = [.. state.Participants.Select((p, i) => new SuccessionParticipantRecord
            {
                Id = p.Id,
                Position = (byte)i,
                GeoPlaceId = p.PlaceId,
                RoleId = (byte)p.Role.Id,
                ContinuesAfter = p.Continues,
                NewParentId = p.NewParentId,
                NewSchemeCode = p.NewCode?.SchemeCode,
                NewCodeValue = p.NewCode?.Value,
                NewOfficialName = p.NewOfficialName,
            })],
        };
        Apply(row, state);
        dbContext.Successions.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(Succession succession, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(succession);
        var row = await FindAsync(succession.SuccessionId, ct).ConfigureAwait(false) ?? throw new ConcurrencyConflictException("La sucesión ya no existe en el maestro.");
        Apply(row, succession.State);
        dbContext.Entry(row).Property(s => s.Version).OriginalValue = succession.PersistedVersion;
    }

    public Task AddReviewAsync(AddressReview review, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(review);
        ct.ThrowIfCancellationRequested();
        dbContext.SuccessionAddressReviews.Add(new SuccessionAddressReviewRecord
        {
            SuccessionId = review.SuccessionId,
            OwnerId = review.ReviewId,
            TenantId = dbContext.CurrentTenantId,
            OwnerTypeId = (byte)review.OwnerType.Id,
            DecisionId = (byte)review.Decision.Id,
            TargetPlaceId = review.TargetPlaceId,
            ResolvedAt = review.ResolvedAt,
            ResolvedBy = review.ResolvedBy,
            Reason = review.Reason,
        });
        return Task.CompletedTask;
    }

    private Task<SuccessionRecord?> FindAsync(Guid id, CancellationToken ct) => dbContext.Successions.Include(s => s.Participants).FirstOrDefaultAsync(s => s.Id == id, ct);

    private async Task<CodeFacts?> DescribeCodeAsync(SuccessionCode? code, CancellationToken ct)
    {
        if (code is null)
        {
            return null;
        }

        var scheme = await dbContext.CodeSchemes.AsNoTracking().FirstOrDefaultAsync(s => s.Code == code.SchemeCode && s.IsActive, ct).ConfigureAwait(false);
        return scheme is null
            ? null
            : new CodeFacts(
                scheme.ValuePattern,
                DomainEnumeration.FromValue<CodePrefixRule>(scheme.PrefixRuleId)!,
                await dbContext.OfficialCodes.AsNoTracking().AnyAsync(c => c.SchemeId == scheme.Id && c.Value == code.Value, ct).ConfigureAwait(false));
    }

    /// <summary>Lo que cambia después de proponer: la decisión y el avance de cada lugar.</summary>
    private static void Apply(SuccessionRecord row, SuccessionState state)
    {
        row.StatusId = (byte)state.Status.Id;
        (row.DecidedAt, row.DecidedBy, row.DecisionReason) = (state.Decision?.DecidedAt, state.Decision?.DecidedBy, state.Decision?.Reason);
        row.Version = state.Version;
        foreach (var participant in state.Participants)
        {
            var target = row.Participants.Find(p => p.Id == participant.Id)!;
            (target.AppliedAt, target.Attempts) = (participant.AppliedAt, (byte)participant.Attempts);
            (target.FailedAt, target.FailureReason) = (participant.FailedAt, participant.FailureReason);
        }
    }

    private static SuccessionState StateOf(SuccessionRecord row) =>
        new(row.Id, DomainEnumeration.FromValue<SuccessionType>(row.TypeId)!, DomainEnumeration.FromValue<SuccessionStatus>(row.StatusId)!, row.Version)
        {
            LegalAct = row.LegalAct,
            EffectiveOn = row.EffectiveOn,
            Note = row.Note,
            ProposedAt = row.ProposedAt,
            ProposedBy = row.ProposedBy,
            Decision = row.DecidedBy is null ? null : new SuccessionDecision(row.DecidedBy, row.DecidedAt!.Value, row.DecisionReason),
            Participants = [.. row.Participants.OrderBy(p => p.Position).Select(p => new SuccessionParticipant(p.Id, p.GeoPlaceId, DomainEnumeration.FromValue<ParticipantRole>(p.RoleId)!)
            {
                Continues = p.ContinuesAfter,
                NewParentId = p.NewParentId,
                NewCode = p.NewCodeValue is null ? null : new SuccessionCode(p.NewSchemeCode!, p.NewCodeValue),
                NewOfficialName = p.NewOfficialName,
                AppliedAt = p.AppliedAt,
                Attempts = p.Attempts,
                FailedAt = p.FailedAt,
                FailureReason = p.FailureReason,
            })],
        };
}
