using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Names;
using Mdm.Application.Geography.Places;
using Mdm.Application.Geography.PostalZones;
using Mdm.Application.Geography.Successions;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Sucesiones, zonas postales y nombres vacíos para las pruebas sin base de datos: todo es un 404.</summary>
public sealed class FakeGeoChanges : ISuccessionReadStore, ISuccessionRepository, IPostalZoneReadStore, IPostalZoneRepository, IPlaceNameRepository, IGeoPlaceRepository
{
    public Task<StorePage<SuccessionSummaryDto, SuccessionPosition>> ListAsync(SuccessionFilter filter, StoreSlice<SuccessionPosition> slice, CancellationToken ct) =>
        Task.FromResult(new StorePage<SuccessionSummaryDto, SuccessionPosition>([], null));

    public Task<SuccessionDto?> GetAsync(Guid id, CancellationToken ct) => Task.FromResult<SuccessionDto?>(null);

    public Task<bool> ExistsAsync(Guid id, CancellationToken ct) => Task.FromResult(false);

    public Task<StorePage<AffectedAddressDto, AddressPosition>> ListAffectedAsync(
        (Guid SuccessionId, AddressReviewStatus? Status) filter, StoreSlice<AddressPosition> slice, CancellationToken ct) =>
        Task.FromResult(new StorePage<AffectedAddressDto, AddressPosition>([], null));

    public Task<AffectedAddressDto?> FindAffectedAsync(Guid successionId, Guid reviewId, CancellationToken ct) => Task.FromResult<AffectedAddressDto?>(null);

    public Task<(int Own, int Others)> CountAffectedAsync(Guid successionId, CancellationToken ct) => Task.FromResult((0, 0));

    Task<Succession?> ISuccessionRepository.GetAsync(Guid id, CancellationToken ct) => Task.FromResult<Succession?>(null);

    public Task<SuccessionFacts> DescribeAsync(SuccessionState state, CancellationToken ct) => Task.FromResult(new SuccessionFacts(new Dictionary<Guid, PlaceFacts>(), null));

    public Task AddAsync(Succession succession, CancellationToken ct) => Task.CompletedTask;

    public Task UpdateAsync(Succession succession, CancellationToken ct) => Task.CompletedTask;

    public Task AddReviewAsync(AddressReview review, CancellationToken ct) => Task.CompletedTask;

    public Task<StorePage<PostalZoneDto, PlacePosition>> ListAsync(PostalZoneFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct) =>
        Task.FromResult(new StorePage<PostalZoneDto, PlacePosition>([], null));

    public Task<PostalZoneDto?> GetAsync(Guid id, DateOnly day, CancellationToken ct) => Task.FromResult<PostalZoneDto?>(null);

    Task<PostalZone?> IPostalZoneRepository.GetAsync(Guid id, CancellationToken ct) => Task.FromResult<PostalZone?>(null);

    public Task<PostalPolicy?> GetPolicyAsync(string countryCode, CancellationToken ct) => Task.FromResult<PostalPolicy?>(null);

    public Task<IReadOnlyList<PostalPlace>> GetPlacesAsync(IReadOnlyList<Guid> ids, CancellationToken ct) => Task.FromResult<IReadOnlyList<PostalPlace>>([]);

    public Task<bool> CodeExistsAsync(string countryCode, string code, CancellationToken ct) => Task.FromResult(false);

    public Task AddAsync(PostalZone zone, string actor, CancellationToken ct) => Task.CompletedTask;

    public Task UpdateAsync(PostalZone zone, string actor, CancellationToken ct) => Task.CompletedTask;

    public Task LockTreeAsync(CancellationToken ct) => Task.CompletedTask;

    Task<GeoPlace?> IGeoPlaceRepository.GetAsync(Guid id, CancellationToken ct) => Task.FromResult<GeoPlace?>(null);

    public Task<PlaceParent?> GetParentAsync(Guid id, CancellationToken ct) => Task.FromResult<PlaceParent?>(null);

    public Task<PlaceUse> GetUseAsync(Guid id, CancellationToken ct) => Task.FromResult(new PlaceUse(false, false));

    public Task<bool> IsCodeTakenAsync(string schemeCode, string value, CancellationToken ct) => Task.FromResult(false);

    public Task<LevelFacts> GetNextLevelAsync(PlaceParent parent, CancellationToken ct) => Task.FromResult(new LevelFacts(false));

    public Task<NewCodeFacts> GetCodeFactsAsync(SuccessionCode code, Guid? parentId, CancellationToken ct) => Task.FromResult(new NewCodeFacts(Scheme: null));

    public Task<SiblingFacts> GetSiblingsAsync(Guid parentId, string officialName, CancellationToken ct) => Task.FromResult(new SiblingFacts(false, []));

    public Task<MoveFacts> GetMoveFactsAsync(Guid id, Guid newParentId, CancellationToken ct) => Task.FromResult(new MoveFacts(false, false));

    public Task AddAsync(GeoPlace place, string actor, CancellationToken ct) => Task.CompletedTask;

    public Task UpdateAsync(GeoPlace place, string actor, CancellationToken ct) => Task.CompletedTask;

    Task<PlaceNames?> IPlaceNameRepository.GetAsync(Guid placeId, CancellationToken ct) => Task.FromResult<PlaceNames?>(null);

    public Task UpdateAsync(PlaceNames names, string actor, CancellationToken ct) => Task.CompletedTask;
}
