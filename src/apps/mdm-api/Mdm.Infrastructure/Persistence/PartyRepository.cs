using Mdm.Application.Common.Exceptions;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio del agregado Party. Lee rastreado y escribe por diferencias; confirma con la unidad de trabajo del alcance, que
/// comparte el <c>DbContext</c>. El tenant lo aplica el filtro global: la Party de otro no existe aquí.
/// </summary>
internal sealed class PartyRepository(MdmDbContext dbContext) : IPartyRepository
{
    private const byte ActiveCountry = 1;

    public async Task<Party?> GetAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var record = await FindAsync(id, cancellationToken).ConfigureAwait(false);
        return record is null ? null : PartyRecordMapper.ToParty(record);
    }

    public async Task<PartyCatalogs> GetCatalogsAsync(CancellationToken cancellationToken = default)
    {
        var schemes = await dbContext.IdentifierSchemes.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        var roleTypes = await dbContext.PartyRoleTypes.AsNoTracking().ToListAsync(cancellationToken).ConfigureAwait(false);
        var classifications = await dbContext.PartyClassificationSchemes.AsNoTracking()
            .Where(s => s.IsActive).Include(s => s.Values).ToListAsync(cancellationToken).ConfigureAwait(false);
        var kinds = await dbContext.EstablishmentKinds.AsNoTracking().Where(k => k.IsActive).ToListAsync(cancellationToken).ConfigureAwait(false);
        var fillingKinds = await dbContext.FillingSiteKinds.AsNoTracking().Where(k => k.IsActive).Select(k => k.Code).ToListAsync(cancellationToken).ConfigureAwait(false);
        var countries = await dbContext.Countries.AsNoTracking()
            .Where(c => c.StatusId == ActiveCountry).Select(c => c.Alpha2).ToListAsync(cancellationToken).ConfigureAwait(false);

        return new PartyCatalogs(
            schemes.ToDictionary(s => s.Code, s => new IdentifierScheme(s.Code, s.CountryCode)
            {
                Pattern = s.Pattern,
                MinLength = s.MinLength,
                MaxLength = s.MaxLength,
                IsFiscal = s.IsFiscal,
                IsActive = s.IsActive,
                AllowedTypes = TypesOf(s.AllowsOrganization, s.AllowsPerson),
            }),
            roleTypes.ToDictionary(r => r.Code, r => new RoleType(r.Code)
            {
                RequiresFiscalIdentifier = r.RequiresFiscalIdentifier,
                AllowsBusinessUnits = r.AllowsBusinessUnits,
                IsActive = r.IsActive,
                AllowedTypes = TypesOf(r.AllowsOrganization, r.AllowsPerson),
            }))
        {
            Classifications = classifications.ToDictionary(
                s => s.Code, IReadOnlySet<string> (s) => s.Values.Where(v => v.IsActive).Select(v => v.Code).ToHashSet()),
            Kinds = kinds.ToDictionary(k => k.Code, k => new EstablishmentKind(k.Code, k.IsSupported)),
            FillingSiteKinds = fillingKinds.ToHashSet(StringComparer.Ordinal),
            Countries = countries.ToHashSet(),
        };
    }

    public Task<bool> CodeExistsAsync(Code code, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(code);
        var value = code.GetValue();
        return dbContext.Parties.AsNoTracking().AnyAsync(p => p.Code == value, cancellationToken);
    }

    public Task<bool> IdentifierExistsAsync(IdentifierKey key, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(key);
        return dbContext.PartyIdentifiers.AsNoTracking().AnyAsync(
            i => i.CountryCode == key.CountryCode && i.SchemeCode == key.SchemeCode && i.Value == key.Value, cancellationToken);
    }

    public async Task<IReadOnlySet<Guid>> CurrentCompaniesAsync(IReadOnlyCollection<Guid> ids, DateOnly day, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(ids);
        if (ids.Count == 0)
        {
            return new HashSet<Guid>();
        }

        var active = (byte)PartyRoleStatus.Active.Id;
        var found = await dbContext.PartyRoles.AsNoTracking()
            .Where(r => ids.Contains(r.PartyId) && r.RoleTypeCode == RoleType.InternalCompany && r.StatusId == active
                && r.ValidFrom <= day && (r.ValidTo == null || r.ValidTo >= day))
            .Select(r => r.PartyId)
            .ToListAsync(cancellationToken)
            .ConfigureAwait(false);
        return found.ToHashSet();
    }

    public async Task<SiteLocation?> FindLocationAsync(Guid id, DateOnly day, CancellationToken cancellationToken = default)
    {
        var row = await dbContext.Locations.AsNoTracking().FirstOrDefaultAsync(l => l.Id == id, cancellationToken).ConfigureAwait(false);
        return row is null ? null : new SiteLocation(LocationRecordMapper.ToLocation(row).IsUsableOn(day), row.AddressLine1 is not null);
    }

    public Task<bool?> IsBusinessUnitActiveAsync(string code, CancellationToken cancellationToken = default) =>
        dbContext.BusinessUnits.AsNoTracking().Where(u => u.Code == code).Select(u => (bool?)u.IsActive).FirstOrDefaultAsync(cancellationToken);

    public async Task<IReadOnlyDictionary<string, AssignableSystem>> FindSystemsAsync(
        IReadOnlyCollection<string> codes, CancellationToken cancellationToken = default)
    {
        var rows = await dbContext.ExternalSystems.AsNoTracking().Where(s => codes.Contains(s.Code)).Include(s => s.Instances)
            .ToListAsync(cancellationToken).ConfigureAwait(false);
        return rows.Select(s => (s.Code, System: ExternalSystemRecordMapper.ToExternalSystem(s))).ToDictionary(
            s => s.Code,
            s => new AssignableSystem(
                s.System.ExternalSystemId,
                s.System.Status == ExternalSystemStatus.Active,
                s.System.Data.Origin,
                s.System.Data.Instances.ToDictionary(i => i.Code, i => i.IsActive, StringComparer.Ordinal)),
            StringComparer.Ordinal);
    }

    public Task AddAsync(Party party, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(party);
        cancellationToken.ThrowIfCancellationRequested();
        // El tenant forma parte de las claves foráneas de sus partes: se fija antes de que EF empiece a rastrear la fila.
        var record = new PartyRecord { Id = party.PartyId, TenantId = dbContext.CurrentTenantId };
        PartyRecordMapper.Apply(party, record);
        dbContext.Parties.Add(record);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(Party party, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(party);
        var record = await FindAsync(party.PartyId, cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La Party ya no existe en el maestro.");
        PartyRecordMapper.Apply(party, record);
        dbContext.Entry(record).Property(p => p.Version).OriginalValue = party.PersistedVersion;
    }

    private async Task<PartyRecord?> FindAsync(Guid id, CancellationToken ct) =>
        dbContext.Parties.Local.FirstOrDefault(p => p.Id == id)
        ?? await PartyQueries.WithParts(dbContext.Parties).FirstOrDefaultAsync(p => p.Id == id, ct).ConfigureAwait(false);

    private static HashSet<PartyType> TypesOf(bool organization, bool person)
    {
        var types = new HashSet<PartyType>();
        if (organization)
        {
            types.Add(PartyType.ORGANIZATION);
        }

        if (person)
        {
            types.Add(PartyType.PERSON);
        }

        return types;
    }
}

internal static class PartyQueries
{
    /// <summary>La Party con lo que hace falta para evaluar sus asignaciones.</summary>
    public static IQueryable<PartyRecord> WithAssignments(IQueryable<PartyRecord> parties) =>
        parties.Include(p => p.Roles).Include(p => p.BusinessUnits).ThenInclude(a => a.Systems).AsSplitQuery();

    /// <summary>La Party con todas sus partes, una consulta por colección para no multiplicar filas.</summary>
    public static IQueryable<PartyRecord> WithParts(IQueryable<PartyRecord> parties) => parties
        .Include(p => p.Identifiers)
        .Include(p => p.Roles)
        .Include(p => p.Classifications)
        .Include(p => p.Establishments).ThenInclude(e => e.Purposes)
        .Include(p => p.BusinessUnits).ThenInclude(a => a.Systems)
        .Include(p => p.FillingSites).ThenInclude(s => s.Zones)
        .AsSplitQuery();
}
