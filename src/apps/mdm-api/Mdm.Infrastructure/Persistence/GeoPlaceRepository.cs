using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Places;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de los lugares que se registran o corrigen a mano. Lee rastreado y confirma con la unidad de trabajo del alcance.</summary>
internal sealed class GeoPlaceRepository(MdmDbContext dbContext) : IGeoPlaceRepository, IAsyncDisposable
{
    private static readonly byte Active = (byte)PlaceStatus.Active.Id;
    private static readonly byte[] Open = [(byte)SuccessionStatus.Proposed.Id, (byte)SuccessionStatus.Approved.Id];

    private SessionLock? _turn;

    public async Task LockTreeAsync(CancellationToken ct) => _turn ??= await SessionLock.WaitAsync(dbContext, SessionLock.PlaceTree, ct).ConfigureAwait(false);

    public async Task<GeoPlace?> GetAsync(Guid id, CancellationToken ct)
    {
        var row = await PlaceWriting.FindAsync(dbContext, id, ct).ConfigureAwait(false);
        return row is null ? null : GeoPlace.Load(StateOf(row));
    }

    public async Task<PlaceParent?> GetParentAsync(Guid id, CancellationToken ct)
    {
        var row = await dbContext.GeoPlaces.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct).ConfigureAwait(false);
        return row is null
            ? null
            : new PlaceParent(row.Id, DomainEnumeration.FromValue<PlaceType>(row.TypeId)!, DomainEnumeration.FromValue<PlaceStatus>(row.StatusId)!, row.Path)
            {
                CountryId = row.CountryPlaceId,
                Level = row.LevelOrder,
                IsEnding = await dbContext.SuccessionParticipants.AsNoTracking()
                    .AnyAsync(x => x.GeoPlaceId == id && x.ContinuesAfter == false && Open.Contains(x.Succession.StatusId), ct).ConfigureAwait(false),
            };
    }

    public async Task<PlaceUse> GetUseAsync(Guid id, CancellationToken ct) => new(
        await dbContext.GeoPlaces.AsNoTracking().AnyAsync(p => p.ParentId == id && p.StatusId == Active, ct).ConfigureAwait(false),
        await dbContext.SuccessionParticipants.AsNoTracking()
            .AnyAsync(x => (x.GeoPlaceId == id || x.NewParentId == id) && Open.Contains(x.Succession.StatusId), ct).ConfigureAwait(false));

    public Task<bool> IsCodeTakenAsync(string schemeCode, string value, CancellationToken ct) =>
        dbContext.OfficialCodes.AsNoTracking().AnyAsync(c => c.Scheme.Code == schemeCode && c.Value == value, ct);

    public async Task AddAsync(GeoPlace place, string actor, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(place);
        var (state, stamp) = (place.State, (Actor: actor, At: OutboxCapture.Now()));
        var row = new GeoPlaceRecord
        {
            Id = state.Id,
            TypeId = (byte)state.Type.Id,
            StatusId = (byte)state.Status.Id,
            CountryPlaceId = state.CountryId,
            ParentId = state.ParentId,
            LevelOrder = (byte?)state.Level,
            PathSegment = state.PathSegment,
            Path = state.Path,
            Depth = (byte)state.Path.Count(c => c == '/'),
            ValidFrom = state.ValidFrom,
            TradeOriginId = state.Trade is null ? null : (byte)TradeOrigin.Manual.Id,
            CreatedBy = stamp.Actor,
            CreatedAt = stamp.At,
        };
        var sources = await FindSourcesAsync(state, ct).ConfigureAwait(false);
        await AddCodesAsync((row, state), sources, stamp, ct).ConfigureAwait(false);
        SetPoint(row, state.Point, sources);
        SetTrade(row, state.Trade);
        dbContext.GeoPlaces.Add(row);
        await PlaceWriting.ApplyAsync(dbContext, (row, PlaceNames.Load(NamesOf(state))), stamp, ct).ConfigureAwait(false);
        (row.UpdatedBy, row.UpdatedAt) = (null, null);
    }

    public async Task UpdateAsync(GeoPlace place, string actor, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(place);
        var state = place.State;
        var row = await PlaceWriting.FindAsync(dbContext, state.Id, ct).ConfigureAwait(false) ?? throw new ConcurrencyConflictException("El lugar ya no existe en el maestro.");
        row.StatusId = (byte)state.Status.Id;
        SetTrade(row, state.Trade);
        (row.Version, row.UpdatedBy, row.UpdatedAt) = (state.Version, actor, OutboxCapture.Now());
        dbContext.Entry(row).Property(p => p.Version).OriginalValue = place.PersistedVersion;
        if (state.Type == PlaceType.Country)
        {
            await SetCountryStatusAsync(row, ct).ConfigureAwait(false);
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (_turn is not null)
        {
            await _turn.DisposeAsync().ConfigureAwait(false);
        }
    }

    private static PlaceNamesState NamesOf(GeoPlaceState state) =>
        new(state.Id, state.Type, state.Status, state.Version) { OfficialName = state.OfficialName, Names = state.Names };

    private async Task<Dictionary<string, SourceLicenseRecord>> FindSourcesAsync(GeoPlaceState state, CancellationToken ct)
    {
        var codes = state.Codes.Select(c => c.Source.Code).Append(state.Point?.Source.Code).OfType<string>().Distinct().ToArray();
        return await dbContext.SourceLicenses.Where(s => codes.Contains(s.Code)).ToDictionaryAsync(s => s.Code, ct).ConfigureAwait(false);
    }

#pragma warning disable S107 // El lugar y su estado, las fuentes, quién firma y la cancelación.
    private async Task AddCodesAsync(
        (GeoPlaceRecord Row, GeoPlaceState State) place, Dictionary<string, SourceLicenseRecord> sources, (string Actor, DateTimeOffset At) stamp, CancellationToken ct)
#pragma warning restore S107
    {
        var codes = place.State.Codes.Select(c => c.SchemeCode).ToArray();
        var schemes = await dbContext.CodeSchemes.Where(s => codes.Contains(s.Code)).ToDictionaryAsync(s => s.Code, ct).ConfigureAwait(false);
        place.Row.Codes.AddRange(place.State.Codes.Select(c => new OfficialCodeRecord
        {
            Id = c.Id,
            Value = c.Value,
            ValidFrom = c.ValidFrom,
            Scheme = schemes[c.SchemeCode],
            Source = sources[c.Source.Code],
            SourceVersion = c.Source.Version,
            CreatedBy = stamp.Actor,
            CreatedAt = stamp.At,
        }));
    }

    private static void SetPoint(GeoPlaceRecord row, PlacePoint? point, Dictionary<string, SourceLicenseRecord> sources)
    {
        if (point is null)
        {
            return;
        }

        (row.Latitude, row.Longitude, row.PointPrecisionId) = (point.Latitude, point.Longitude, (byte)point.Precision.Id);
        (row.PointSource, row.PointSourceVersion) = (sources[point.Source.Code], point.Source.Version);
    }

    /// <summary>Las funciones son filas propias: se quitan las que sobran y se añaden las que faltan.</summary>
    private void SetTrade(GeoPlaceRecord row, TradeData? trade)
    {
        if (trade is null)
        {
            return;
        }

        (row.UneceStatusId, row.UneceStatusDate, row.IataCode) = ((byte)trade.Status.Id, trade.StatusDate, trade.IataCode);
        var wanted = trade.Functions.Select(f => f.Code.ToString()).ToList();
        var withdrawn = row.Functions.Where(f => !wanted.Contains(f.FunctionCode)).ToList();
        dbContext.RemoveRange(withdrawn);
        row.Functions.RemoveAll(withdrawn.Contains);
        row.Functions.AddRange(wanted.Where(c => !row.Functions.Exists(f => f.FunctionCode == c))
            .Select(c => new TradeLocationFunctionRecord { GeoPlaceId = row.Id, FunctionCode = c }).ToList());
    }

    /// <summary>El país y su lugar son el mismo dato en dos tablas.</summary>
    private async Task SetCountryStatusAsync(GeoPlaceRecord row, CancellationToken ct)
    {
        var country = await dbContext.Countries.SingleAsync(c => c.Id == row.Id, ct).ConfigureAwait(false);
        (country.StatusId, country.UpdatedBy, country.UpdatedAt) = (row.StatusId, row.UpdatedBy, row.UpdatedAt);
        country.Version++;
    }

    private static GeoPlaceState StateOf(GeoPlaceRecord row) =>
        new(row.Id, DomainEnumeration.FromValue<PlaceType>(row.TypeId)!, DomainEnumeration.FromValue<PlaceStatus>(row.StatusId)!, row.Version)
        {
            CountryId = row.CountryPlaceId,
            ParentId = row.ParentId,
            Level = row.LevelOrder,
            PathSegment = row.PathSegment,
            Path = row.Path,
            OfficialName = row.OfficialName,
            ValidFrom = row.ValidFrom,
            Codes = [.. row.Codes.Select(c => new PlaceCodeEntry(c.Id, c.Scheme.Code, c.Value)
            {
                ValidFrom = c.ValidFrom,
                ValidTo = c.ValidTo,
                Source = new SourceCitation(c.Source.Code, c.SourceVersion),
            })],
            Trade = row.UneceStatusId is { } status
                ? new TradeData([.. row.Functions.Select(f => TradeFunction.Find(f.FunctionCode[0])!)], DomainEnumeration.FromValue<UneceStatus>(status)!)
                {
                    StatusDate = row.UneceStatusDate,
                    IataCode = row.IataCode,
                }
                : null,
            Point = row is { Latitude: { } latitude, Longitude: { } longitude, PointPrecisionId: { } precision }
                ? new PlacePoint(latitude, longitude, DomainEnumeration.FromValue<GeoPrecision>(precision)!, new SourceCitation(row.PointSource?.Code ?? string.Empty, row.PointSourceVersion))
                : null,
        };
}
