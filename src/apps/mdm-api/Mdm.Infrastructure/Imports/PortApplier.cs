using System.Text.Json;
using Mdm.Application.Geography.Imports;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Imports;

/// <summary>Quién firma los cambios de un lote y de qué publicación salen.</summary>
internal sealed record ImportStamp(string Actor, DateTimeOffset At, DateOnly Today, string SourceVersion);

/// <summary>
/// Aplica un tramo de diferencias aprobadas sobre los lugares: crea, corrige o desactiva, nunca borra. Una diferencia que ya no se puede
/// aplicar queda marcada con su motivo y no detiene a las demás.
/// </summary>
internal sealed class PortApplier(MdmDbContext dbContext, ImportStamp stamp)
{
    private const string Undetermined = "und";
    private const string Changed = "El lugar cambió en MDM después de aprobar el lote.";
    private const string Taken = "Otro lugar ya tiene ese código.";
    private const string NoCountry = "MDM ya no tiene activo el país de este lugar.";
    private const string InactiveParent = "El país o la división de este lugar está desactivado en MDM.";

    private static readonly byte Active = (byte)PlaceStatus.Active.Id;

    private SourceLicenseRecord _source = null!;
    private CodeSchemeRecord _scheme = null!;
    private Dictionary<Guid, GeoPlaceRecord> _targets = [];
    private Dictionary<string, Guid> _countries = [];
    private HashSet<Guid> _activeParents = [];
    private HashSet<string> _taken = [];

    public async Task ApplyAsync(IReadOnlyList<ImportDiffRecord> diffs, CancellationToken ct)
    {
        await LoadAsync(diffs, ct).ConfigureAwait(false);
        foreach (var diff in diffs)
        {
            if (diff.DecisionId == DiffDecision.Exclude.Id)
            {
                diff.ApplyStatusId = (byte)DiffApplyStatus.Skipped.Id;
                continue;
            }

            diff.ApplyError = diff.KindId == DiffKind.Added.Id ? Add(diff) : Update(diff);
            diff.ApplyStatusId = (byte)(diff.ApplyError is null ? DiffApplyStatus.Applied : DiffApplyStatus.Failed).Id;
        }
    }

    private async Task LoadAsync(IReadOnlyList<ImportDiffRecord> diffs, CancellationToken ct)
    {
        _source = await dbContext.SourceLicenses.SingleAsync(s => s.Code == UnLocode.Source, ct).ConfigureAwait(false);
        _scheme = await dbContext.CodeSchemes.SingleAsync(s => s.Code == UnLocode.Scheme, ct).ConfigureAwait(false);
        var ids = diffs.Where(d => d.TargetPlaceId is not null).Select(d => d.TargetPlaceId!.Value).ToArray();
        _targets = await dbContext.GeoPlaces.Where(p => ids.Contains(p.Id))
            .Include(p => p.Names).ThenInclude(n => n.Source)
            .Include(p => p.Codes).ThenInclude(c => c.Scheme)
            .Include(p => p.Codes).ThenInclude(c => c.Source)
            .Include(p => p.Functions)
            .AsSplitQuery()
            .ToDictionaryAsync(p => p.Id, ct).ConfigureAwait(false);
        // Nada queda activo bajo un lugar desactivado: pudo desactivarse después de comparar el lote.
        var parents = _targets.Values.Select(p => p.ParentId).Distinct().ToArray();
        _activeParents = (await dbContext.GeoPlaces.AsNoTracking().Where(p => parents.Contains(p.Id) && p.StatusId == Active).Select(p => p.Id)
            .ToListAsync(ct).ConfigureAwait(false)).ToHashSet();
        _countries = await dbContext.Countries.AsNoTracking().Where(c => c.StatusId == Active).ToDictionaryAsync(c => c.Alpha2, c => c.Id, ct).ConfigureAwait(false);
        var added = diffs.Where(d => d.KindId == DiffKind.Added.Id).Select(d => d.CodeValue!).ToArray();
        var taken = await dbContext.OfficialCodes.AsNoTracking()
            .Where(c => c.SchemeId == _scheme.Id && added.Contains(c.Value)).Select(c => c.Value).ToListAsync(ct).ConfigureAwait(false);
        _taken = taken.ToHashSet(StringComparer.Ordinal);
    }

    private string? Add(ImportDiffRecord diff)
    {
        var port = PortOf(diff);
        if (_taken.Contains(port.Code))
        {
            return Taken;
        }

        if (!_countries.TryGetValue(port.CountryCode, out var country))
        {
            return NoCountry;
        }

        // El padre es el país: MDM no tiene las subdivisiones de ISO 3166-2 con que UNECE ubica cada lugar.
        var place = new GeoPlaceRecord
        {
            Id = Guid.NewGuid(),
            TypeId = (byte)PlaceType.TradeLocation.Id,
            CountryPlaceId = country,
            ParentId = country,
            PathSegment = port.Code,
            Path = $"{port.CountryCode}/{port.Code}",
            Depth = 1,
            CreatedBy = stamp.Actor,
            CreatedAt = stamp.At,
            Version = 1,
        };
        place.Codes.Add(new OfficialCodeRecord
        {
            Id = Guid.NewGuid(),
            Value = port.Code,
            Scheme = _scheme,
            Source = _source,
            SourceVersion = stamp.SourceVersion,
            CreatedBy = stamp.Actor,
            CreatedAt = stamp.At,
        });
        Fill(place, port);
        dbContext.GeoPlaces.Add(place);
        diff.TargetPlaceId = place.Id;
        return null;
    }

    private string? Update(ImportDiffRecord diff)
    {
        if (diff.TargetPlaceId is not { } id || !_targets.TryGetValue(id, out var place) || place.Version != diff.BaselineVersion)
        {
            return Changed;
        }

        if (diff.KindId == DiffKind.Removed.Id)
        {
            place.StatusId = (byte)PlaceStatus.Inactive.Id;
        }
        else if (place.StatusId != Active && !_activeParents.Contains(place.ParentId ?? Guid.Empty))
        {
            return InactiveParent;
        }
        else
        {
            Fill(place, PortOf(diff));
        }

        (place.Version, place.UpdatedBy, place.UpdatedAt) = (place.Version + 1, stamp.Actor, stamp.At);
        return null;
    }

    private void Fill(GeoPlaceRecord place, PublishedPort port)
    {
        place.StatusId = Active;
        place.TradeOriginId = (byte)TradeOrigin.Unece.Id;
        place.UneceStatusId = port.Status is null ? null : (byte)GeographyLiterals.Find<UneceStatus>(port.Status)!.Id;
        place.UneceStatusDate = port.StatusDate;
        place.IataCode = port.Iata;
        place.OfficialName = port.Name;
        place.NormalizedName = GeographyText.NormalizeName(port.Name);
        SetName(place, PlaceNameKind.Official, port.Name);
        SetName(place, PlaceNameKind.Transliterated, port.PlainName);
        SetPoint(place, port);
        var withdrawn = place.Functions.Where(f => !port.Functions.Contains(f.FunctionCode, StringComparison.Ordinal)).ToList();
        dbContext.RemoveRange(withdrawn);
        place.Functions.RemoveAll(withdrawn.Contains);
        place.Functions.AddRange(port.Functions.Select(c => c.ToString())
            .Where(c => !place.Functions.Exists(f => f.FunctionCode == c)).Select(c => new TradeLocationFunctionRecord { GeoPlaceId = place.Id, FunctionCode = c }).ToList());
    }

    private void SetPoint(GeoPlaceRecord place, PublishedPort port)
    {
        var hasPoint = port.Latitude is not null;
        (place.Latitude, place.Longitude) = (port.Latitude, port.Longitude);
        place.PointPrecisionId = hasPoint ? (byte)GeoPrecision.Locality.Id : null;
        place.PointSource = hasPoint ? _source : null;
        place.PointSourceLicenseId = hasPoint ? _source.Id : null;
        place.PointSourceVersion = hasPoint ? stamp.SourceVersion : null;
    }

    /// <summary>El nombre anterior se conserva con su fecha de fin; si empezó hoy, se corrige en el sitio.</summary>
    private void SetName(GeoPlaceRecord place, PlaceNameKind kind, string? name)
    {
        var open = place.Names.Find(n => n.KindId == kind.Id && n.LanguageCode == Undetermined && n.ValidTo is null);
        if (open?.Name == name)
        {
            return;
        }

        var isReplaced = open is not null && Supersede(open, name);
        if (name is not null && !isReplaced)
        {
            place.Names.Add(new GeoPlaceNameRecord
            {
                Id = Guid.NewGuid(),
                Name = name,
                NormalizedName = GeographyText.NormalizeName(name),
                LanguageCode = Undetermined,
                KindId = (byte)kind.Id,
                IsPreferred = kind == PlaceNameKind.Official,
                ValidFrom = open is null ? null : stamp.Today,
                Source = _source,
                SourceVersion = stamp.SourceVersion,
                CreatedBy = stamp.Actor,
                CreatedAt = stamp.At,
            });
        }
    }

    /// <summary>Verdadero si el nombre nuevo quedó en la misma fila; si no, la fila queda cerrada.</summary>
    private bool Supersede(GeoPlaceNameRecord open, string? name)
    {
        var startedToday = open.ValidFrom == stamp.Today;
        (open.UpdatedBy, open.UpdatedAt) = (stamp.Actor, stamp.At);
        if (startedToday && name is not null)
        {
            (open.Name, open.NormalizedName, open.SourceVersion) = (name, GeographyText.NormalizeName(name), stamp.SourceVersion);
            return true;
        }

        open.ValidTo = startedToday ? stamp.Today : stamp.Today.AddDays(-1);
        return false;
    }

    private static PublishedPort PortOf(ImportDiffRecord diff) =>
        JsonSerializer.Deserialize<PublishedPort>(diff.Published!, GeoImportProcessor.Json) ?? throw new InvalidOperationException($"La diferencia {diff.Id} no guarda lo que publica la fuente.");
}
