using System.Linq.Expressions;
using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Locations;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Lectura de lugares, sin rastreo y sin filtro por tenant (D-069). El nombre de cada nivel y el esquema de su código salen de la
/// escalera del país: aquí no hay ninguna regla de un país concreto.
/// </summary>
internal sealed class PlaceReadStore(MdmDbContext dbContext) : IPlaceReadStore
{
    public async Task<TerritorialSchemaDto?> GetTerritorialSchemaAsync(string countryCode, CancellationToken ct)
    {
        var schema = await dbContext.CountryTerritorialSchemas.AsNoTracking()
            .Include(s => s.Levels).ThenInclude(l => l.Scheme)
            .FirstOrDefaultAsync(s => dbContext.Countries.Any(c => c.Id == s.CountryId && c.Alpha2 == countryCode), ct)
            .ConfigureAwait(false);
        if (schema is null)
        {
            return null;
        }

        var counts = await dbContext.GeoPlaces.AsNoTracking()
            .Where(p => p.CountryPlaceId == schema.CountryId && p.LevelOrder != null)
            .GroupBy(p => p.LevelOrder!.Value)
            .Select(g => new { Level = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Level, g => g.Count, ct)
            .ConfigureAwait(false);
        return new TerritorialSchemaDto(
            countryCode,
            [.. schema.Levels.OrderBy(l => l.LevelOrder).Select(l => new TerritorialLevelDto(
                l.LevelOrder, l.CanonicalLabel, l.LocalLabel, l.Scheme.Code, l.IsAddressLevel, counts.GetValueOrDefault(l.LevelOrder)))],
            schema.UsesPostalCode,
            schema.PostalCodePattern,
            schema.Version,
            new AuditDto(schema.CreatedAt, schema.CreatedBy, schema.UpdatedAt, schema.UpdatedBy));
    }

    public async Task<IReadOnlyList<CodeSchemeDto>> ListCodeSchemesAsync(CancellationToken ct)
    {
        var rows = await dbContext.CodeSchemes.AsNoTracking()
            .Select(s => new
            {
                Scheme = s,
                Country = dbContext.Countries.Where(c => c.Id == s.CountryPlaceId).Select(c => c.Alpha2).FirstOrDefault(),
                Source = dbContext.SourceLicenses.Where(l => l.Id == s.DefaultSourceLicenseId).Select(l => l.Code).First(),
                Count = dbContext.OfficialCodes.Count(c => c.Scheme.Id == s.Id),
            })
            .OrderBy(s => s.Country).ThenBy(s => s.Scheme.Code)
            .ToListAsync(ct)
            .ConfigureAwait(false);
        return [.. rows.Select(r => PlaceMapper.ToScheme(r.Scheme, r.Country) with { DefaultSourceCode = r.Source, CodeCount = r.Count })];
    }

    public async Task<IReadOnlyList<SourceDto>> ListSourcesAsync(CancellationToken ct)
    {
        var rows = await dbContext.SourceLicenses.AsNoTracking().OrderBy(s => s.Code).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(PlaceMapper.ToSource)];
    }

    public async Task<PlaceRows> ListAsync(PlaceFilter filter, PlaceWindow window, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(filter);
        ArgumentNullException.ThrowIfNull(window);
        var query = Filter(dbContext.GeoPlaces.AsNoTracking(), filter);
        if (filter.ParentId is not null || filter.PathPrefix is not null)
        {
            query = FilterByParent(query, filter, await FormerParents.LoadAsync(dbContext, filter.Day, ct).ConfigureAwait(false));
        }

        int? total = window.WithTotal ? await query.CountAsync(ct).ConfigureAwait(false) : null;
        var ordered = PlacePaging.Order(PlacePaging.After(query, filter, window.After), filter).Skip(window.Skip).Take(window.Take + 1);

        // Los nombres solo hacen falta para decir cuál coincidió.
        var rows = await (filter.Name is null ? ordered : ordered.Include(p => p.Names)).Include(p => p.Functions).ToListAsync(ct).ConfigureAwait(false);
        var page = rows.Take(window.Take).ToList();
        var tree = await PlaceTree.LoadAsync(dbContext, page, filter.Day, ct).ConfigureAwait(false);
        var last = rows.Count > window.Take ? PlacePaging.PositionOf(page[^1], filter.Sort) : null;
        return new PlaceRows([.. page.Select(p => new PlaceSummaryDto(tree.NodeOf(p), MatchedNameOf(p, filter)) { TradeLocation = PlaceMapper.ToTradeLocation(p) })], last, total);
    }

    public async Task<PlaceDto?> GetAsync(PlaceLookup lookup, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(lookup);
        var (id, day, full) = lookup;
        IQueryable<GeoPlaceRecord> query = dbContext.GeoPlaces.AsNoTracking().Include(p => p.Functions).Include(p => p.Successors);
        if (full)
        {
            query = query.Include(p => p.Names).ThenInclude(n => n.Source)
                .Include(p => p.Codes).ThenInclude(c => c.Source)
                .Include(p => p.Codes).ThenInclude(c => c.Scheme)
                .Include(p => p.PointSource)
                .AsSplitQuery();
        }

        var row = await query.FirstOrDefaultAsync(p => p.Id == id, ct).ConfigureAwait(false);
        if (row is null)
        {
            return null;
        }

        var tree = await PlaceTree.LoadAsync(dbContext, [row], day, ct).ConfigureAwait(false);
        var place = new PlaceDto(
            tree.NodeOf(row),
            tree.LevelLabelOf(row),
            row.ValidFrom,
            row.ValidTo,
            PlaceMapper.IsCurrent(row.ValidFrom, row.ValidTo, day),
            new AuditDto(row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy))
        {
            TradeLocation = PlaceMapper.ToTradeLocation(row),
            Successors = await SuccessorsOfAsync(row, day, ct).ConfigureAwait(false),
        };
        return !full
            ? place
            : place with
            {
                Names = [.. row.Names.OrderBy(n => n.KindId).ThenBy(n => n.LanguageCode, StringComparer.Ordinal).ThenBy(n => n.Id).Select(n => PlaceMapper.ToName(n, day))],
                Codes = [.. row.Codes.OrderBy(c => c.Scheme.Code, StringComparer.Ordinal).ThenBy(c => c.Id).Select(c => PlaceMapper.ToCode(c, tree.CanonicalSchemeOf(row), day))],
                Successions = await SuccessionsOfAsync(id, ct).ConfigureAwait(false),
                GeoReference = PlaceMapper.ToGeoReference(row),
                ChildCount = await dbContext.GeoPlaces.CountAsync(IsChildOf(id, await FormerParents.LoadAsync(dbContext, day, ct).ConfigureAwait(false)), ct).ConfigureAwait(false),
            };
    }

    private async Task<IReadOnlyList<PlaceRefDto>> SuccessorsOfAsync(GeoPlaceRecord row, DateOnly day, CancellationToken ct)
    {
        if (row.Successors.Count == 0)
        {
            return [];
        }

        var ids = row.Successors.Select(s => s.SuccessorId).ToArray();
        var places = await dbContext.GeoPlaces.AsNoTracking().Where(p => ids.Contains(p.Id)).OrderBy(p => p.NormalizedName).ThenBy(p => p.Id).ToListAsync(ct).ConfigureAwait(false);
        var tree = await PlaceTree.LoadAsync(dbContext, places, day, ct).ConfigureAwait(false);
        return [.. places.Select(p => tree.NodeOf(p).Self)];
    }

    private async Task<IReadOnlyList<SuccessionRefDto>> SuccessionsOfAsync(Guid placeId, CancellationToken ct)
    {
        var rejected = (byte)SuccessionStatus.Rejected.Id;
        var rows = await dbContext.SuccessionParticipants.AsNoTracking().Where(p => p.GeoPlaceId == placeId && p.Succession.StatusId != rejected)
            .OrderByDescending(p => p.Succession.EffectiveOn).ThenBy(p => p.SuccessionId)
            .Select(p => new { p.SuccessionId, p.Succession.TypeId, p.Succession.StatusId, p.RoleId, p.Succession.EffectiveOn }).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(r => new SuccessionRefDto(
            r.SuccessionId, ReferenceNames.Of<SuccessionType>(r.TypeId), ReferenceNames.Of<SuccessionStatus>(r.StatusId), ReferenceNames.Of<ParticipantRole>(r.RoleId), r.EffectiveOn))];
    }

    public async Task<IReadOnlyList<PlaceCodeMatchDto>> FindByCodeAsync(CodeLookup lookup, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(lookup);
        var (value, schemeCode, day) = lookup;
        var codes = await dbContext.OfficialCodes.AsNoTracking()
            .Include(c => c.Scheme)
            .Include(c => c.Source)
            .Where(c => c.Value == value && (schemeCode == null || c.Scheme.Code == schemeCode) && (c.ValidFrom == null || c.ValidFrom <= day))
            .OrderBy(c => c.Scheme.Code)
            .ToListAsync(ct)
            .ConfigureAwait(false);
        var ids = codes.Select(c => c.GeoPlaceId).Distinct().ToArray();
        var places = await dbContext.GeoPlaces.AsNoTracking().Where(p => ids.Contains(p.Id)).ToListAsync(ct).ConfigureAwait(false);
        var tree = await PlaceTree.LoadAsync(dbContext, places, day, ct).ConfigureAwait(false);
        var canonical = places.ToDictionary(p => p.Id, tree.CanonicalSchemeOf);
        return [.. codes.Select(c => new PlaceCodeMatchDto(c.GeoPlaceId, PlaceMapper.ToCode(c, canonical[c.GeoPlaceId], day)))];
    }

    private IQueryable<GeoPlaceRecord> Filter(IQueryable<GeoPlaceRecord> query, PlaceFilter f)
    {
        Expression<Func<GeoPlaceRecord, bool>>?[] conditions =
        [
            HasStatus([.. f.Statuses.Select(s => (byte)s.Id)]),
            ExistsOn(f.Day),
            HasName(f),
            f.CodeValue is null ? null : HasCode(f.CodeValue, f.SchemeCode, f.Day),
            f.CountryCode is { } country ? p => dbContext.Countries.Any(c => c.Id == p.CountryPlaceId && c.Alpha2 == country) : null,
            f.Type is null ? null : HasType((byte)f.Type.Id),
            f.Level is { } level ? p => p.LevelOrder == level : null,
            f.UsableForAddresses ? IsUsableForAddresses() : null,
        ];
        return conditions.OfType<Expression<Func<GeoPlaceRecord, bool>>>().Aggregate(query, (filtered, condition) => filtered.Where(condition));
    }

    private static IQueryable<GeoPlaceRecord> FilterByParent(IQueryable<GeoPlaceRecord> query, PlaceFilter f, FormerParents former)
    {
        if (f.ParentId is { } parent)
        {
            query = query.Where(IsChildOf(parent, former));
        }

        if (f.PathPrefix is { } prefix)
        {
            var (moved, under) = (former.Ids, former.Under(prefix));
            query = query.Where(p => (p.Path.StartsWith(prefix) && !moved.Contains(p.Id)) || under.Contains(p.Id));
        }

        return query;
    }

    /// <summary>Hijo ese día: los de hoy menos los que llegaron después, más los que se fueron.</summary>
    private static Expression<Func<GeoPlaceRecord, bool>> IsChildOf(Guid parent, FormerParents former)
    {
        var (moved, children) = (former.Ids, former.ChildrenOf(parent));
        return p => (p.ParentId == parent && !moved.Contains(p.Id)) || children.Contains(p.Id);
    }

    private static Expression<Func<GeoPlaceRecord, bool>> HasStatus(byte[] statuses) => p => statuses.Contains(p.StatusId);

    private static Expression<Func<GeoPlaceRecord, bool>> HasType(byte type) => p => p.TypeId == type;

    /// <summary>Un lugar histórico, que solo sale si se pide su estado, ya terminó: su fecha de fin no lo oculta.</summary>
    internal static Expression<Func<GeoPlaceRecord, bool>> ExistsOn(DateOnly day)
    {
        var historical = (byte)PlaceStatus.Historical.Id;
        return p => (p.ValidFrom == null || p.ValidFrom <= day) && (p.ValidTo == null || p.ValidTo >= day || p.StatusId == historical);
    }

    /// <summary>La misma regla que <see cref="GeographyText.Matches"/>, en SQL: el nombre, o una de sus palabras, empieza por el texto.</summary>
    internal static Expression<Func<GeoPlaceRecord, bool>> HasNameStarting(string term, DateOnly day)
    {
        var word = ' ' + term;
        return p => p.Names.Any(n => (n.NormalizedName.StartsWith(term) || n.NormalizedName.Contains(word))
            && (n.ValidFrom == null || n.ValidFrom <= day) && (n.ValidTo == null || n.ValidTo >= day));
    }

    private static Expression<Func<GeoPlaceRecord, bool>> HasNameContaining(string term, DateOnly day) => p => p.Names.Any(n =>
        n.NormalizedName.Contains(term) && (n.ValidFrom == null || n.ValidFrom <= day) && (n.ValidTo == null || n.ValidTo >= day));

    private static Expression<Func<GeoPlaceRecord, bool>>? HasName(PlaceFilter f)
    {
        if (f.Name is not { } term)
        {
            return null;
        }

        return f.NameContains ? HasNameContaining(term, f.Day) : HasNameStarting(term, f.Day);
    }

    private static Expression<Func<GeoPlaceRecord, bool>> HasCode(string value, string? scheme, DateOnly day) => p => p.Codes.Any(c =>
        c.Value == value && (scheme == null || c.Scheme.Code == scheme)
        && (c.ValidFrom == null || c.ValidFrom <= day) && (c.ValidTo == null || c.ValidTo >= day));

    private Expression<Func<GeoPlaceRecord, bool>> IsUsableForAddresses()
    {
        var active = (byte)PlaceStatus.Active.Id;
        return p => p.StatusId == active
            && dbContext.CountryTerritorialLevels.Any(l => l.CountryId == p.CountryPlaceId && l.LevelOrder == p.LevelOrder && l.IsAddressLevel);
    }

    internal static string? MatchedNameOf(GeoPlaceRecord place, PlaceFilter filter)
    {
        if (filter.Name is not { } term || GeographyText.Matches(place.NormalizedName, term, filter.NameContains))
        {
            return null;
        }

        return place.Names
            .Where(n => PlaceMapper.IsCurrent(n.ValidFrom, n.ValidTo, filter.Day) && GeographyText.Matches(n.NormalizedName, term, filter.NameContains))
            .OrderBy(n => n.KindId).ThenBy(n => n.Id)
            .FirstOrDefault()?.Name;
    }
}

/// <summary>Los antepasados, la escalera y el código canónico de unos lugares, leídos de una vez para toda la página.</summary>
internal sealed class PlaceTree
{
    private const string CountryScheme = "ISO-3166-1-A2";

    private readonly Dictionary<string, GeoPlaceRecord> _byPath;
    private readonly Dictionary<Guid, string> _countries;
    private readonly Dictionary<(Guid Country, byte Level), CountryTerritorialLevelRecord> _levels;
    private readonly ILookup<Guid, OfficialCodeRecord> _codes;
    private readonly Dictionary<Guid, string> _formerNames;
    private readonly DateOnly _day;
    private readonly FormerParents _parents;

#pragma warning disable S107 // Las lecturas que componen el árbol y la fecha a la que se mira.
    private PlaceTree(
        Dictionary<string, GeoPlaceRecord> byPath,
        Dictionary<Guid, string> countries,
        Dictionary<(Guid Country, byte Level), CountryTerritorialLevelRecord> levels,
        ILookup<Guid, OfficialCodeRecord> codes,
        (Dictionary<Guid, string> Names, FormerParents Parents, DateOnly Day) then)
#pragma warning restore S107
    {
        (_byPath, _countries, _levels, _codes) = (byPath, countries, levels, codes);
        (_formerNames, _parents, _day) = then;
    }

#pragma warning disable S107 // Dónde leer, qué lugares, a qué fecha y la cancelación.
    public static async Task<PlaceTree> LoadAsync(MdmDbContext db, IReadOnlyList<GeoPlaceRecord> places, DateOnly day, CancellationToken ct)
#pragma warning restore S107
    {
        var parents = await FormerParents.LoadAsync(db, day, ct).ConfigureAwait(false);
        var known = places.ToDictionary(parents.PathOf, StringComparer.Ordinal);
        var missing = places.SelectMany(p => AncestorPathsOf(parents.PathOf(p))).Distinct(StringComparer.Ordinal).Where(p => !known.ContainsKey(p)).ToArray();
        var moved = parents.At(missing);
        foreach (var ancestor in await db.GeoPlaces.AsNoTracking().Where(p => missing.Contains(p.Path) || moved.Contains(p.Id)).ToListAsync(ct).ConfigureAwait(false))
        {
            known[parents.PathOf(ancestor)] = ancestor;
        }

        var countryIds = places.Select(p => p.CountryPlaceId).Distinct().ToArray();
        var countries = await db.Countries.AsNoTracking().Where(c => countryIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.Alpha2, ct).ConfigureAwait(false);
        var levels = await db.CountryTerritorialLevels.AsNoTracking().Include(l => l.Scheme).Where(l => countryIds.Contains(l.CountryId)).ToListAsync(ct).ConfigureAwait(false);
        var ids = known.Values.Select(p => p.Id).ToArray();
        var schemes = levels.Select(l => l.Scheme.Code).Append(CountryScheme).Append(UnLocode.Scheme).Distinct().ToArray();
        var codes = await db.OfficialCodes.AsNoTracking()
            .Include(c => c.Scheme)
            .Where(c => ids.Contains(c.GeoPlaceId) && schemes.Contains(c.Scheme.Code)
                && (c.ValidFrom == null || c.ValidFrom <= day) && (c.ValidTo == null || c.ValidTo >= day))
            .ToListAsync(ct)
            .ConfigureAwait(false);
        return new PlaceTree(known, countries, levels.ToDictionary(l => (l.CountryId, l.LevelOrder)), codes.ToLookup(c => c.GeoPlaceId),
            (await FormerNamesAsync(db, ids, day, ct).ConfigureAwait(false), parents, day));
    }

    /// <summary>El nombre oficial que tenía cada lugar ese día, si después cambió: el que se guardó como histórico, en el idioma del de hoy.</summary>
#pragma warning disable S107 // Dónde leer, qué lugares, a qué fecha y la cancelación.
    private static async Task<Dictionary<Guid, string>> FormerNamesAsync(MdmDbContext db, Guid[] ids, DateOnly day, CancellationToken ct)
#pragma warning restore S107
    {
        if (day >= BusinessClock.PlatformToday(TimeProvider.System))
        {
            return [];
        }

        var (historical, official) = ((byte)PlaceNameKind.Historical.Id, (byte)PlaceNameKind.Official.Id);
        var names = await db.GeoPlaceNames.AsNoTracking()
            .Where(n => ids.Contains(n.GeoPlaceId) && n.KindId == historical)
            .Where(n => (n.ValidFrom == null || n.ValidFrom <= day) && n.ValidTo >= day)
            .Where(n => db.GeoPlaces.Any(p => p.Id == n.GeoPlaceId
                    && p.Names.Any(o => o.KindId == official && o.ValidTo == null && o.LanguageCode == n.LanguageCode && o.Name == p.OfficialName)))
            .OrderBy(n => n.ValidTo).Select(n => new { n.GeoPlaceId, n.Name }).ToListAsync(ct).ConfigureAwait(false);
        return names.GroupBy(n => n.GeoPlaceId).ToDictionary(g => g.Key, g => g.First().Name);
    }

    public PlaceNodeDto NodeOf(GeoPlaceRecord place) => new(
        RefOf(place),
        _countries[place.CountryPlaceId],
        _parents.ParentOf(place),
        _parents.PathOf(place),
        [.. AncestorPathsOf(_parents.PathOf(place)).Select(path => RefOf(_byPath[path]))],
        place.Version);

    /// <summary>«Distrito» en el Perú, «Comuna» en Chile; nulo si el lugar no es una división de la escalera.</summary>
    public string? LevelLabelOf(GeoPlaceRecord place) => LevelOf(place)?.LocalLabel;

    /// <summary>El nivel de una dirección: el distrito en el Perú, la comuna en Chile.</summary>
    public bool IsAddressLevel(GeoPlaceRecord place) => LevelOf(place)?.IsAddressLevel ?? false;

    /// <summary>El esquema de su nivel; en el país, el código ISO de dos letras, y en un lugar de comercio, UN/LOCODE.</summary>
    public string? CanonicalSchemeOf(GeoPlaceRecord place)
    {
        if (place.TypeId == PlaceType.TradeLocation.Id)
        {
            return UnLocode.Scheme;
        }

        return place.TypeId == PlaceType.Country.Id ? CountryScheme : LevelOf(place)?.Scheme.Code;
    }

    private CountryTerritorialLevelRecord? LevelOf(GeoPlaceRecord place) =>
        place.LevelOrder is { } level ? _levels.GetValueOrDefault((place.CountryPlaceId, level)) : null;

    private PlaceRefDto RefOf(GeoPlaceRecord place)
    {
        var scheme = CanonicalSchemeOf(place);
        var code = _codes[place.Id].FirstOrDefault(c => c.Scheme.Code == scheme);
        return new PlaceRefDto(
            place.Id,
            ReferenceNames.Of<PlaceType>(place.TypeId),
            StatusOf(place).Name,
            place.LevelOrder,
            _formerNames.GetValueOrDefault(place.Id, place.OfficialName),
            code is null ? null : new CodeRefDto(code.Scheme.Code, code.Value));
    }

    /// <summary>Un lugar histórico estaba activo hasta su último día.</summary>
    private PlaceStatus StatusOf(GeoPlaceRecord place) =>
        place.StatusId == PlaceStatus.Historical.Id && place.ValidTo >= _day ? PlaceStatus.Active : DomainEnumeration.FromValue<PlaceStatus>(place.StatusId)!;

    /// <summary>De la raíz al padre: <c>PE/15/1501</c> da <c>PE</c> y <c>PE/15</c>.</summary>
    private static IEnumerable<string> AncestorPathsOf(string path)
    {
        for (var i = path.IndexOf('/', StringComparison.Ordinal); i >= 0; i = path.IndexOf('/', i + 1))
        {
            yield return path[..i];
        }
    }
}

/// <summary>De fila a dato publicado.</summary>
internal static class PlaceMapper
{
    public static bool IsCurrent(DateOnly? from, DateOnly? to, DateOnly day) => (from is null || from <= day) && (to is null || to >= day);

    public static OfficialCodeDto ToCode(OfficialCodeRecord row, string? canonicalScheme, DateOnly day) => new(
        row.Id,
        row.Scheme.Code,
        row.Value,
        row.Scheme.Authority,
        row.Scheme.Code == canonicalScheme,
        row.ValidFrom,
        row.ValidTo,
        IsCurrent(row.ValidFrom, row.ValidTo, day),
        new SourceRefDto(row.Source.Code, row.SourceVersion),
        ToLicense(row.Source));

    public static PlaceNameDto ToName(GeoPlaceNameRecord row, DateOnly day) => new(
        row.Id,
        row.Name,
        row.LanguageCode,
        ReferenceNames.Of<PlaceNameKind>(row.KindId),
        row.IsPreferred,
        row.ValidFrom,
        row.ValidTo,
        IsCurrent(row.ValidFrom, row.ValidTo, day),
        new SourceRefDto(row.Source.Code, row.SourceVersion),
        ToLicense(row.Source));

    /// <summary>Un esquema sin su fuente ni cuántos códigos tiene: los añade quien lo lee.</summary>
    public static CodeSchemeDto ToScheme(CodeSchemeRecord row, string? countryCode)
    {
        (bool Applies, PlaceType Type)[] types =
        [
            (row.AppliesToCountry, PlaceType.Country),
            (row.AppliesToAdministrativeDivision, PlaceType.AdministrativeDivision),
            (row.AppliesToLocality, PlaceType.Locality),
            (row.AppliesToTradeLocation, PlaceType.TradeLocation),
        ];
        return new CodeSchemeDto(row.Code, row.Name, row.Authority, countryCode)
        {
            Description = row.Description,
            AppliesTo = [.. types.Where(t => t.Applies).Select(t => t.Type.Name)],
            ValuePattern = row.ValuePattern,
            MaxLength = row.MaxLength,
            PrefixRule = ReferenceNames.Of<CodePrefixRule>(row.PrefixRuleId),
            IsCanonical = row.IsCanonical,
            DefaultSourceCode = string.Empty,
            IsActive = row.IsActive,
            Version = row.Version,
        };
    }

    /// <summary>Lo que UN/LOCODE dice del lugar; nulo si no es de comercio.</summary>
    public static TradeLocationDto? ToTradeLocation(GeoPlaceRecord row)
    {
        if (row.TradeOriginId is not { } origin)
        {
            return null;
        }

        var functions = row.Functions.Select(f => f.FunctionCode[0]).ToList();
        var status = row.UneceStatusId is { } id ? DomainEnumeration.FromValue<UneceStatus>(id) : null;
        return new TradeLocationDto(row.PathSegment, TradeFunction.NamesOf(functions), status?.Name, row.UneceStatusDate, row.IataCode)
        {
            UsableInTradeDocuments = UnLocode.IsUsableInTradeDocuments(DomainEnumeration.FromValue<PlaceStatus>(row.StatusId)!, status, functions),
            Origin = ReferenceNames.Of<TradeOrigin>(origin),
        };
    }

    public static GeoReferenceDto? ToGeoReference(GeoPlaceRecord row) => row.PointSource is not { } source
        ? null
        : new GeoReferenceDto(
            row.Latitude!.Value,
            row.Longitude!.Value,
            ReferenceNames.Of<GeoPrecision>(row.PointPrecisionId!.Value),
            new SourceRefDto(source.Code, row.PointSourceVersion),
            ToLicense(source));

    public static SourceDto ToSource(SourceLicenseRecord row) =>
        new(row.Code, row.Authority, row.LicenseName, ReferenceNames.Of<Redistribution>(row.RedistributionId))
        {
            LicenseUrl = row.LicenseUrl,
            AttributionText = row.AttributionText,
            ConfirmedOn = row.ConfirmedOn,
            EvidenceRef = row.EvidenceRef,
            Version = row.Version,
        };

    public static LicenseDto ToLicense(SourceLicenseRecord row) => new(ReferenceNames.Of<Redistribution>(row.RedistributionId), row.AttributionText);
}

/// <summary>Orden total de PL-01 y continuación tras una posición: el campo pedido y el <c>id</c>.</summary>
internal static class PlacePaging
{
    private static readonly Expression<Func<GeoPlaceRecord, string>> ByName = p => p.NormalizedName;
    private static readonly Expression<Func<GeoPlaceRecord, string>> ByPath = p => p.Path;
    private static readonly Expression<Func<GeoPlaceRecord, DateTimeOffset>> ByUpdatedAt = p => p.UpdatedAt ?? p.CreatedAt;

    public static IQueryable<GeoPlaceRecord> Order(IQueryable<GeoPlaceRecord> query, PlaceFilter f) => f.Sort switch
    {
        PlaceSort.Path => Order(query, ByPath, f.Descending),
        PlaceSort.UpdatedAt => Order(query, ByUpdatedAt, f.Descending),
        _ => Order(query, ByName, f.Descending),
    };

    public static IQueryable<GeoPlaceRecord> After(IQueryable<GeoPlaceRecord> query, PlaceFilter f, PlacePosition? after) => (after, f.Sort) switch
    {
        (null, _) => query,
        (_, PlaceSort.Path) => query.Where(KeysetPaging.Beyond(ByPath, (after.Key, after.Id), f.Descending)),
        (_, PlaceSort.UpdatedAt) => query.Where(KeysetPaging.Beyond(ByUpdatedAt, (after.Key, after.Id), f.Descending)),
        _ => query.Where(KeysetPaging.Beyond(ByName, (after.Key, after.Id), f.Descending)),
    };

    public static PlacePosition PositionOf(GeoPlaceRecord row, PlaceSort sort) => new(
        sort switch
        {
            PlaceSort.Path => row.Path,
            PlaceSort.UpdatedAt => PartySortKeys.Of(row.UpdatedAt ?? row.CreatedAt),
            _ => row.NormalizedName,
        },
        row.Id);

    private static IQueryable<GeoPlaceRecord> Order<TKey>(IQueryable<GeoPlaceRecord> query, Expression<Func<GeoPlaceRecord, TKey>> key, bool descending) =>
        (descending ? query.OrderByDescending(key) : query.OrderBy(key)).ThenBy(p => p.Id);
}
