using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>De las filas de Party a lo que publica el contrato. <c>isCurrent</c> se calcula al leer, no se guarda.</summary>
internal static class PartyDtoMapper
{
    public static PartyDto ToParty(PartyRecord row, DateOnly day, IReadOnlyDictionary<Guid, PartyLabelDto> companies)
    {
        var party = PartyRecordMapper.ToParty(row);
        return new PartyDto(row.Id, party.Type.Name, row.Code, row.LegalName, row.TradeName, party.Status.Name, row.Version)
        {
            Identifiers = [.. party.Identifiers.Select(i => ToDto(i, day))],
            Roles = [.. party.Roles.Select(r => ToDto(r, day, companies))],
            Classifications = [.. party.Classifications.Select(c => new PartyClassificationDto(c.Id, c.SchemeCode, c.Value)
            {
                ValidFrom = c.Validity.From,
                ValidTo = c.Validity.To,
                IsCurrent = c.Validity.Includes(day),
            })],
            Establishments = [.. party.Establishments.Select(e => ToDto(e, row.Id))],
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

    private static EstablishmentDto ToDto(Establishment e, Guid partyId) => new(e.Id, partyId, e.Code, e.Data.KindCode, e.Data.Name)
    {
        TaxEstablishmentCode = e.Data.TaxEstablishmentCode,
        IsPrincipal = e.Data.IsPrincipal,
        IsActive = e.IsActive,
        IsClosed = e.IsClosed,
        ClosedAt = e.Closure?.At,
        ClosedBy = e.Closure?.By,
        Address = new AddressDto(e.Data.Address.Line1, e.Data.Address.CountryCode)
        {
            Line2 = e.Data.Address.Line2,
            Ubigeo = e.Data.Address.Ubigeo,
            Department = e.Data.Address.Department,
            Province = e.Data.Address.Province,
            District = e.Data.Address.District,
            PostalCode = e.Data.Address.PostalCode,
            Reference = e.Data.Address.Reference,
        },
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
