using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography;
using Mdm.Application.Geography.Names;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Infrastructure.Messaging;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

internal sealed class SourceCatalog(MdmDbContext dbContext) : ISourceCatalog
{
    public Task<bool> ExistsAsync(string code, CancellationToken ct) => dbContext.SourceLicenses.AsNoTracking().AnyAsync(s => s.Code == code, ct);
}

/// <summary>Repositorio de los nombres de un lugar. Lee rastreado y confirma con la unidad de trabajo del alcance.</summary>
internal sealed class PlaceNameRepository(MdmDbContext dbContext) : IPlaceNameRepository
{
    public async Task<PlaceNames?> GetAsync(Guid placeId, CancellationToken ct)
    {
        var row = await PlaceWriting.FindAsync(dbContext, placeId, ct).ConfigureAwait(false);
        return row is null ? null : PlaceWriting.NamesOf(row);
    }

    public async Task UpdateAsync(PlaceNames names, string actor, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(names);
        var row = await PlaceWriting.FindAsync(dbContext, names.State.PlaceId, ct).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El lugar ya no existe en el maestro.");
        await PlaceWriting.ApplyAsync(dbContext, (row, names), (actor, OutboxCapture.Now()), ct).ConfigureAwait(false);
        dbContext.Entry(row).Property(p => p.Version).OriginalValue = names.PersistedVersion;
    }
}

/// <summary>Cómo se escribe un lugar: siempre cargado entero, porque su evento lleva su estado completo.</summary>
internal static class PlaceWriting
{
    public static Task<GeoPlaceRecord?> FindAsync(MdmDbContext dbContext, Guid id, CancellationToken ct) => dbContext.GeoPlaces
        .Include(p => p.Names).ThenInclude(n => n.Source)
        .Include(p => p.Codes).ThenInclude(c => c.Scheme)
        .Include(p => p.Codes).ThenInclude(c => c.Source)
        .Include(p => p.Functions)
        .Include(p => p.Successors)
        .AsSplitQuery()
        .FirstOrDefaultAsync(p => p.Id == id, ct);

    public static PlaceNames NamesOf(GeoPlaceRecord row) => PlaceNames.Load(
        new PlaceNamesState(row.Id, DomainEnumeration.FromValue<PlaceType>(row.TypeId)!, DomainEnumeration.FromValue<PlaceStatus>(row.StatusId)!, row.Version)
        {
            OfficialName = row.OfficialName,
            Names = [.. row.Names.Select(n => new PlaceNameEntry(n.Id, n.Name, n.LanguageCode, DomainEnumeration.FromValue<PlaceNameKind>(n.KindId)!)
            {
                IsPreferred = n.IsPreferred,
                ValidFrom = n.ValidFrom,
                ValidTo = n.ValidTo,
                SourceCode = n.Source.Code,
                SourceVersion = n.SourceVersion,
            })],
        });

    /// <summary>Escribe solo los nombres que cambian; ninguno se borra. También sube la versión del lugar.</summary>
#pragma warning disable S107 // Dónde, qué lugar con qué nombres, quién firma y la cancelación.
    public static async Task ApplyAsync(MdmDbContext dbContext, (GeoPlaceRecord Row, PlaceNames Names) change, (string Actor, DateTimeOffset At) stamp, CancellationToken ct)
#pragma warning restore S107
    {
        var (row, state) = (change.Row, change.Names.State);
        var codes = state.Names.Select(n => n.SourceCode).Distinct().ToArray();
        var sources = await dbContext.SourceLicenses.Where(s => codes.Contains(s.Code)).ToDictionaryAsync(s => s.Code, ct).ConfigureAwait(false);
        foreach (var entry in state.Names)
        {
            var name = row.Names.Find(n => n.Id == entry.Id);
            if (name is null)
            {
                name = new GeoPlaceNameRecord { Id = entry.Id, LanguageCode = entry.LanguageCode, CreatedBy = stamp.Actor, CreatedAt = stamp.At };
                Fill(name, entry, sources);
                row.Names.Add(name);
                // Con identificador propio, EF tomaría la fila por una que ya existe.
                dbContext.Entry(name).State = EntityState.Added;
            }
            else if (Differs(name, entry))
            {
                Fill(name, entry, sources);
                (name.UpdatedBy, name.UpdatedAt) = (stamp.Actor, stamp.At);
            }
        }

        (row.OfficialName, row.NormalizedName) = (state.OfficialName, GeographyText.NormalizeName(state.OfficialName));
        (row.Version, row.UpdatedBy, row.UpdatedAt) = (state.Version, stamp.Actor, stamp.At);
    }

    private static bool Differs(GeoPlaceNameRecord row, PlaceNameEntry entry) =>
        (row.Name, row.KindId, row.IsPreferred, row.ValidTo) != (entry.Name, (byte)entry.Kind.Id, entry.IsPreferred, entry.ValidTo);

    private static void Fill(GeoPlaceNameRecord row, PlaceNameEntry entry, Dictionary<string, SourceLicenseRecord> sources)
    {
        (row.Name, row.NormalizedName) = (entry.Name, GeographyText.NormalizeName(entry.Name));
        (row.KindId, row.IsPreferred) = ((byte)entry.Kind.Id, entry.IsPreferred);
        (row.ValidFrom, row.ValidTo) = (entry.ValidFrom, entry.ValidTo);
        (row.Source, row.SourceVersion) = (sources[entry.SourceCode], entry.SourceVersion);
    }
}
