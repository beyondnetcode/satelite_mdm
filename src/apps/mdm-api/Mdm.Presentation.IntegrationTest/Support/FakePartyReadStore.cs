using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Almacén de lectura en memoria: un socio fijo y ningún catálogo. No hay base de datos.</summary>
internal sealed class FakePartyReadStore : IPartyReadStore
{
    public static readonly Guid KnownPartyId = Guid.Parse("0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11");

    public const long KnownVersion = 7;

    private static readonly PartyDto Known = new(KnownPartyId, "ORGANIZATION", "ORG", "Organización S.A.", null, "Active", KnownVersion)
    {
        CreatedAt = new DateTimeOffset(2026, 10, 21, 15, 4, 5, 100, TimeSpan.Zero),
        CreatedBy = "usuario-001",
    };

    public Task<PartyDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct) => Task.FromResult(id == KnownPartyId ? Known : null);

    public Task<PartyRows> ListAsync(PartyFilter filter, PartyWindow window, CancellationToken ct) => Task.FromResult(new PartyRows([], null, 0));

    public Task<IReadOnlyList<IdentifierSchemeDto>> ListIdentifierSchemesAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<IdentifierSchemeDto>>([]);

    public Task<IReadOnlyList<PartyRoleTypeDto>> ListRoleTypesAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<PartyRoleTypeDto>>([]);

    public Task<IReadOnlyList<ClassificationSchemeDto>> ListClassificationSchemesAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<ClassificationSchemeDto>>([]);

    public Task<IReadOnlyList<RelationshipKindDto>> ListRelationshipKindsAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<RelationshipKindDto>>([]);

    public Task<IReadOnlyList<EstablishmentKindDto>> ListEstablishmentKindsAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<EstablishmentKindDto>>([]);

    public Task<IReadOnlyList<FillingSiteKindDto>> ListFillingSiteKindsAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<FillingSiteKindDto>>([]);
}
