using Mdm.Application.Locations.DTOs;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>De las filas de Party a lo que publica el contrato. <c>isCurrent</c> se calcula al leer, no se guarda.</summary>
internal static class PartyDtoMapper
{
    public static PartyDto ToParty(PartyRecord row, DateOnly day, PartyContext context)
    {
        var party = PartyRecordMapper.ToParty(row);
        return new PartyDto(row.Id, party.Type.Name, row.Code, row.LegalName, row.TradeName, party.Status.Name, row.Version)
        {
            Identifiers = [.. party.Identifiers.Select(i => ToDto(i, day))],
            Roles = [.. party.Roles.Select(r => ToDto(r, day, context.Companies))],
            Classifications = [.. party.Classifications.Select(c => new PartyClassificationDto(c.Id, c.SchemeCode, c.Value)
            {
                ValidFrom = c.Validity.From,
                ValidTo = c.Validity.To,
                IsCurrent = c.Validity.Includes(day),
            })],
            Establishments = [.. party.Establishments.Select(e => ToDto(e, row.Id, context.Sites) with
            {
                FillingSites = [.. party.FillingSites.Where(s => s.EstablishmentId == e.Id).Select(s => ToDto(s, row.Id, day))],
            })],
            BusinessUnits = [.. party.BusinessUnits.Select(a => context.Units.Describe(party, a, new AssignmentDay(day, day, OnlySystemsInUse: false)))],
            CreatedAt = row.CreatedAt,
            CreatedBy = row.CreatedBy,
            UpdatedAt = row.UpdatedAt,
            UpdatedBy = row.UpdatedBy,
        };
    }

    public static PartySummaryDto ToSummary(PartyRecord row, PartyFilter filter, IReadOnlyDictionary<Guid, PartyLabelDto> companies)
    {
        var party = PartyRecordMapper.ToParty(row);
        var primary = party.PrimaryOn(filter.Day);
        return new PartySummaryDto(row.Id, party.Type.Name, row.Code, row.LegalName, row.TradeName, party.Status.Name, row.Version)
        {
            PrimaryIdentifier = primary is null ? null : ToDto(primary, filter.Day),
            CurrentRoleTypeCodes = [.. party.Roles.Where(r => r.IsCurrent(filter.Day)).Select(r => r.RoleTypeCode).Distinct().Order(StringComparer.Ordinal)],
            UpdatedAt = row.UpdatedAt,
            Roles = filter.IncludeRoles ? [.. party.Roles.Select(r => ToDto(r, filter.Day, companies))] : null,
        };
    }

    public static IdentifierSchemeDto ToScheme(IdentifierSchemeRecord s) => new(s.Code, s.Name, s.IsActive)
    {
        CountryCode = s.CountryCode,
        IssuingAuthority = s.IssuingAuthority,
        Pattern = s.Pattern,
        MinLength = s.MinLength,
        MaxLength = s.MaxLength,
        FormatHint = s.FormatHint,
        Example = s.Example,
        IsFiscal = s.IsFiscal,
        Iso6523Icd = s.Iso6523Icd,
        AllowedPartyTypes = TypesOf(s.AllowsOrganization, s.AllowsPerson),
        Version = s.Version,
        CreatedAt = s.CreatedAt,
        CreatedBy = s.CreatedBy,
        UpdatedAt = s.UpdatedAt,
        UpdatedBy = s.UpdatedBy,
    };

    public static PartyRoleTypeDto ToRoleType(PartyRoleTypeRecord r) => new(r.Code, r.Name, r.IsActive)
    {
        Description = r.Description,
        UnEdifact3035Code = r.UnEdifact3035Code,
        AllowedPartyTypes = TypesOf(r.AllowsOrganization, r.AllowsPerson),
        RequiresFiscalIdentifier = r.RequiresFiscalIdentifier,
        Nature = r.NatureId == RoleNature.TRANSACTIONAL.Id ? RoleNature.TRANSACTIONAL.Name : RoleNature.STANDING.Name,
        AllowsBusinessUnits = r.AllowsBusinessUnits,
        Version = r.Version,
        CreatedAt = r.CreatedAt,
        CreatedBy = r.CreatedBy,
        UpdatedAt = r.UpdatedAt,
        UpdatedBy = r.UpdatedBy,
    };

    private static PartyIdentifierDto ToDto(PartyIdentifier i, DateOnly day) => new(i.Id, i.Key.CountryCode, i.Key.SchemeCode, i.Key.Value)
    {
        IsPrimary = i.IsPrimary,
        ValidFrom = i.Validity.From,
        ValidTo = i.Validity.To,
        IsCurrent = i.Validity.Includes(day),
    };

    private static PartyRoleDto ToDto(PartyRole r, DateOnly day, IReadOnlyDictionary<Guid, PartyLabelDto> companies) => new(r.Id, r.RoleTypeCode, r.Status.Name)
    {
        ValidFrom = r.Validity.From,
        ValidTo = r.Validity.To,
        IsCurrent = r.IsCurrent(day),
        CompanyPartyId = r.CompanyPartyId,
        CompanyParty = r.CompanyPartyId is { } id ? companies.GetValueOrDefault(id) : null,
    };

    public static FillingSiteDto ToDto(FillingSite s, Guid partyId, DateOnly day) => new(s.Id, partyId, s.EstablishmentId, s.Code, s.Data.Name)
    {
        KindCode = s.Data.KindCode,
        Status = s.Status.Name,
        ValidFrom = s.Data.Validity.From,
        ValidTo = s.Data.Validity.To,
        IsCurrent = s.IsCurrent(day),
        Location = s.Data.Point is { Latitude: { } latitude, Longitude: { } longitude } point
            ? new FillingPointDto(latitude, longitude, point.GeofenceRadiusMeters)
            : null,
        LocationId = s.Data.LocationId,
        AccessReference = s.Data.AccessReference,
        MaxSimultaneousContainers = s.Data.MaxSimultaneousContainers,
        AcceptsReefer = s.Data.AcceptsReefer,
        AcceptsDangerousGoods = s.Data.AcceptsDangerousGoods,
        ScheduleNotes = s.Data.ScheduleNotes,
        Observations = s.Data.Observations,
        ClosedAt = s.Closure?.At,
        ClosedBy = s.Closure?.By,
        Zones = [.. s.Zones.Select(z => new FillingZoneDto(z.Id, z.Code, z.Data.Name, z.Status.Name)
        {
            MaxSimultaneousContainers = z.Data.MaxSimultaneousContainers,
            Observations = z.Data.Observations,
        })],
        CreatedAt = s.Audit.CreatedAt,
        CreatedBy = s.Audit.CreatedBy,
        UpdatedAt = s.Audit.UpdatedAt,
        UpdatedBy = s.Audit.UpdatedBy,
    };

    private static EstablishmentDto ToDto(Establishment e, Guid partyId, SiteBook sites) => new(e.Id, partyId, e.Code, e.Data.KindCode, e.Data.Name)
    {
        TaxEstablishmentCode = e.Data.TaxEstablishmentCode,
        IsPrincipal = e.Data.IsPrincipal,
        IsActive = e.IsActive,
        IsClosed = e.IsClosed,
        ClosedAt = e.Closure?.At,
        ClosedBy = e.Closure?.By,
        LocationId = e.Data.LocationId,
        Location = sites.LocationOf(e.Data.LocationId),
        Address = sites.AddressOf(e.Data),
        Purposes = [.. e.Purposes.Select(p => new EstablishmentPurposeDto(p.Purpose.Name, p.IsDefault))],
    };

    private static List<string> TypesOf(bool organization, bool person)
    {
        var types = new List<string>();
        if (organization)
        {
            types.Add(PartyType.ORGANIZATION.Name);
        }

        if (person)
        {
            types.Add(PartyType.PERSON.Name);
        }

        return types;
    }
}

/// <summary>Lo que la ficha necesita de otras filas: las empresas que nombran sus roles, los sitios de sus sedes y los catálogos de sus unidades de negocio.</summary>
internal sealed record PartyContext(IReadOnlyDictionary<Guid, PartyLabelDto> Companies, SiteBook Sites, BusinessUnitBook Units);

/// <summary>Dónde está cada sede: la dirección sale de su ubicación o, si no la tiene, de la propia.</summary>
internal sealed class SiteBook(IReadOnlyDictionary<Guid, LocationRecord> locations, AddressBook addresses)
{
    public static async Task<SiteBook> LoadAsync(MdmDbContext db, (IReadOnlyCollection<EstablishmentRecord> Sites, DateOnly Day) request, CancellationToken ct)
    {
        var (sites, day) = request;
        var ids = sites.Select(e => e.LocationId).OfType<Guid>().Distinct().ToArray();
        var locations = ids.Length == 0
            ? []
            : await db.Locations.AsNoTracking().Where(l => ids.Contains(l.Id)).ToDictionaryAsync(l => l.Id, ct).ConfigureAwait(false);
        var places = sites.Where(e => e.LocationId is null).Select(e => (e.AddressCountryCode!, e.GeoPlaceId))
            .Concat(locations.Values.Select(l => (l.CountryCode, l.GeoPlaceId))).ToList();
        return new SiteBook(locations, await AddressBook.LoadAsync(db, places, day, ct).ConfigureAwait(false));
    }

    public LocationRefDto? LocationOf(Guid? id) => id is { } known ? new LocationRefDto(known, locations[known].Code, locations[known].Name) : null;

    /// <summary>La ubicación de una sede siempre tiene dirección: se le exige al enlazarla y después ya no se le puede quitar.</summary>
    public AddressDto AddressOf(EstablishmentData data) => addresses.Publish(
        data.LocationId is { } id ? LocationRecordMapper.ToData(locations[id]).Address! : data.Address!);
}
