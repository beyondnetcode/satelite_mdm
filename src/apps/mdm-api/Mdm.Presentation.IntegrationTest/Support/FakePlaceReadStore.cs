using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Lugares vacíos para las pruebas sin SQL Server: solo interesa llegar hasta el caso de uso.</summary>
internal sealed class FakePlaceReadStore : IPlaceReadStore
{
    public Task<TerritorialSchemaDto?> GetTerritorialSchemaAsync(string countryCode, CancellationToken ct) => Task.FromResult<TerritorialSchemaDto?>(null);

    public Task<PlaceRows> ListAsync(PlaceFilter filter, PlaceWindow window, CancellationToken ct) => Task.FromResult(new PlaceRows([], null, 0));

    public Task<PlaceDto?> GetAsync(PlaceLookup lookup, CancellationToken ct) => Task.FromResult<PlaceDto?>(null);

    public Task<IReadOnlyList<PlaceCodeMatchDto>> FindByCodeAsync(CodeLookup lookup, CancellationToken ct) => Task.FromResult<IReadOnlyList<PlaceCodeMatchDto>>([]);

    public Task<IReadOnlyList<CodeSchemeDto>> ListCodeSchemesAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<CodeSchemeDto>>([]);

    public Task<IReadOnlyList<SourceDto>> ListSourcesAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<SourceDto>>([]);
}
