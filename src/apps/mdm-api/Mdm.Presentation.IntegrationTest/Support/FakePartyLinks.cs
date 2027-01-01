using Mdm.Application.BusinessUnits;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.ExternalReferences;
using Mdm.Application.PartyRelationships;
using Mdm.Domain.PartyRelationships;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Unidades de negocio, lugares de llenado, referencias externas, relaciones y tipos de relación, vacíos: para las pruebas que solo miran la autorización.</summary>
#pragma warning disable S4136 // Las sobrecargas van por puerto: aquí se juntan siete.
internal sealed class FakePartyLinks :
    IBusinessUnitReadStore, IBusinessUnitAssignmentReadStore, IPartyRelationshipReadStore, IRelationshipKindRepository, IRelationshipKindImpactReadStore, IFillingSiteReadStore, IExternalReferenceReadStore
{
    public Task<IReadOnlyList<BusinessUnitDto>> ListAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<BusinessUnitDto>>([]);

    public Task<BusinessUnitDto?> GetAsync(string code, CancellationToken ct) => Task.FromResult<BusinessUnitDto?>(null);

    public Task<PartyBusinessUnitsDto?> ListAsync(Guid partyId, AssignmentDay day, CancellationToken ct) => Task.FromResult<PartyBusinessUnitsDto?>(null);

    public Task<AssignmentRows> SearchAsync(AssignmentFilter filter, AssignmentWindow window, CancellationToken ct) => Task.FromResult(new AssignmentRows([], null));

    public Task<FillingSiteRows> SearchAsync(FillingSiteFilter filter, FillingSiteWindow window, CancellationToken ct) => Task.FromResult(new FillingSiteRows([], null));

    public Task<IReadOnlyList<FillingSiteDto>> FindAsync(IReadOnlyCollection<Guid> ids, DateOnly today, CancellationToken ct) => Task.FromResult<IReadOnlyList<FillingSiteDto>>([]);

    public Task<bool> PlaceExistsAsync(Guid placeId, CancellationToken ct) => Task.FromResult(false);

    public Task<ExternalReferenceDto?> GetAsync(Guid id, CancellationToken ct) => Task.FromResult<ExternalReferenceDto?>(null);

    public Task<ReferenceRows> ListAsync(ReferenceFilter filter, ReferenceWindow window, CancellationToken ct) => Task.FromResult(new ReferenceRows([], null, 0));

    public Task<IReadOnlyList<ServiceReferenceDto>?> ListOfServiceAsync(Guid serviceId, CancellationToken ct) => Task.FromResult<IReadOnlyList<ServiceReferenceDto>?>([]);

    public Task<PartyRelationshipDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct) => Task.FromResult<PartyRelationshipDto?>(null);

    public Task<RelationshipRows> ListAsync(RelationshipFilter filter, RelationshipWindow window, CancellationToken ct) => Task.FromResult(new RelationshipRows([], null, 0));

    Task<RelationshipKind?> IRelationshipKindRepository.GetAsync(string code, CancellationToken cancellationToken) => Task.FromResult<RelationshipKind?>(null);

    public Task<IAsyncDisposable> LockRulesAsync(string code, CancellationToken cancellationToken = default) => throw new NotSupportedException();

    public Task<RoleRuleFacts> GetFactsAsync(RelationshipKind kind, (RoleRules Rules, DateOnly Day) change, CancellationToken cancellationToken = default) =>
        throw new NotSupportedException();

    public Task UpdateAsync(RelationshipKind kind, CancellationToken cancellationToken = default) => throw new NotSupportedException();

    public Task<ImpactRows> GetAsync(ProposedRules proposed, ImpactWindow window, CancellationToken ct) => throw new NotSupportedException();
}
#pragma warning restore S4136
