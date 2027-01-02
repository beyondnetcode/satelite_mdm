using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Imports;
using Mdm.Application.Geography.Imports.Abstractions;
using Mdm.Application.Geography.Imports.DTOs;
using Mdm.Domain.Geography.Imports;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Puertos e importaciones vacíos para las pruebas sin base de datos: todo lote y todo puerto es un 404.</summary>
public sealed class FakeGeoImports : ITradeLocationReadStore, IGeoImportReadStore, IGeoImportRepository
{
    public Task<PlaceRows> SearchAsync(TradeLocationFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct) => Task.FromResult(new PlaceRows([], null, null));

    public Task<Guid?> FindByCodeAsync(string unLocode, CancellationToken ct) => Task.FromResult<Guid?>(null);

    public Task<StorePage<GeoImportDto, PlacePosition>> ListAsync(GeoImportFilter filter, StoreSlice<PlacePosition> slice, CancellationToken ct) =>
        Task.FromResult(new StorePage<GeoImportDto, PlacePosition>([], null));

    public Task<GeoImportDto?> GetAsync(Guid id, CancellationToken ct) => Task.FromResult<GeoImportDto?>(null);

    public Task<StorePage<ImportDiffDto, DiffPosition>> ListDiffsAsync(ImportDiffFilter filter, StoreSlice<DiffPosition> slice, CancellationToken ct) =>
        Task.FromResult(new StorePage<ImportDiffDto, DiffPosition>([], null));

    public Task<bool> SourceExistsAsync(string sourceCode, CancellationToken ct) => Task.FromResult(true);

    public Task<IReadOnlyList<EarlierImport>> ListEarlierAsync(string sourceCode, byte[] sha256, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<EarlierImport>>([new EarlierImport(Guid.NewGuid(), IsSameFile: true, IsFinished: false)]);

    public Task<IReadOnlyDictionary<Guid, IReadOnlyList<UnloadedLine>>> ListUnloadedLinesAsync(IReadOnlyCollection<Guid> importIds, CancellationToken ct) =>
        Task.FromResult<IReadOnlyDictionary<Guid, IReadOnlyList<UnloadedLine>>>(new Dictionary<Guid, IReadOnlyList<UnloadedLine>>());

    public Task<IReadOnlySet<string>> ListActiveCountriesAsync(CancellationToken ct) => Task.FromResult<IReadOnlySet<string>>(new HashSet<string>());

    public Task<IReadOnlyDictionary<string, KnownPort>> ListPortsAsync(IReadOnlyCollection<string> codes, CancellationToken ct) =>
        Task.FromResult<IReadOnlyDictionary<string, KnownPort>>(new Dictionary<string, KnownPort>());

    public Task AddAsync(GeoImport import, CancellationToken ct) => Task.CompletedTask;

    Task<GeoImport?> IGeoImportRepository.GetAsync(Guid id, CancellationToken ct) => Task.FromResult<GeoImport?>(null);

    public Task UpdateAsync(GeoImport import, CancellationToken ct) => Task.CompletedTask;

    public Task<int?> DecideAsync(DiffDecisionBatch batch, CancellationToken ct) => Task.FromResult<int?>(null);

    public Task<bool> IsStaleAsync(Guid importId, CancellationToken ct) => Task.FromResult(false);
}
