using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using BeyondNetCode.Shell.Ddd;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Traducción entre el agregado Party y sus filas.</summary>
internal static class PartyRecordMapper
{
    public static Party ToParty(PartyRecord record) => Party.Load(new PartySnapshot(
        record.Id, Of<PartyType>(record.TypeId), record.Code, new PartyNames(record.LegalName, record.TradeName), Of<PartyStatus>(record.StatusId))
    {
        Audit = AuditMapper.ToProps(record),
        Version = record.Version,
        Identifiers = [.. record.Identifiers.OrderByDescending(i => i.IsPrimary).ThenBy(i => i.ValidFrom).ThenBy(i => i.Id)
            .Select(i => new PartyIdentifier(i.Id, new IdentifierKey(i.CountryCode, i.SchemeCode, i.Value), i.IsPrimary, ValidityOf(i)))],
        Roles = [.. record.Roles.OrderBy(r => r.ValidFrom).ThenBy(r => r.RoleTypeCode, StringComparer.Ordinal).ThenBy(r => r.Id)
            .Select(r => new PartyRole(r.Id, r.RoleTypeCode, Of<PartyRoleStatus>(r.StatusId), ValidityOf(r), r.CompanyPartyId))],
        Classifications = [.. record.Classifications.OrderBy(c => c.SchemeCode, StringComparer.Ordinal).ThenBy(c => c.ValidFrom)
            .Select(c => new PartyClassification(c.Id, c.SchemeCode, c.ValueCode, ValidityOf(c)))],
        Establishments = [.. record.Establishments.OrderBy(e => e.Code, StringComparer.Ordinal).Select(ToEstablishment)],
        BusinessUnits = [.. record.BusinessUnits.OrderBy(a => a.BusinessUnitCode, StringComparer.Ordinal).ThenBy(a => a.ValidFrom).ThenBy(a => a.Id)
            .Select(ToAssignment)],
        FillingSites = [.. record.FillingSites.OrderBy(s => s.Code, StringComparer.Ordinal).Select(FillingSiteRecordMapper.ToFillingSite)],
    });

    /// <summary>Vuelca el agregado sobre su fila, nueva o rastreada: EF emite solo lo que cambió.</summary>
    public static void Apply(Party party, PartyRecord record)
    {
        record.TypeId = (byte)party.Type.Id;
        record.Code = party.Code.GetValue();
        record.LegalName = party.Names.LegalName;
        record.TradeName = party.Names.TradeName;
        record.StatusId = (byte)party.Status.Id;
        record.Version = party.Version;
        AuditMapper.Apply(party.Audit.GetValue(), record);

        foreach (var item in party.Identifiers)
        {
            var row = RowOf(record.Identifiers, item.Id, record);
            (row.CountryCode, row.SchemeCode, row.Value) = item.Key;
            row.IsPrimary = item.IsPrimary;
            SetValidity(row, item.Validity);
        }

        foreach (var item in party.Roles)
        {
            var row = RowOf(record.Roles, item.Id, record);
            row.RoleTypeCode = item.RoleTypeCode;
            row.StatusId = (byte)item.Status.Id;
            row.CompanyPartyId = item.CompanyPartyId;
            SetValidity(row, item.Validity);
        }

        foreach (var item in party.Classifications)
        {
            var row = RowOf(record.Classifications, item.Id, record);
            row.SchemeCode = item.SchemeCode;
            row.ValueCode = item.Value;
            SetValidity(row, item.Validity);
        }

        foreach (var item in party.Establishments)
        {
            Apply(item, RowOf(record.Establishments, item.Id, record), record.UpdatedAt ?? record.CreatedAt);
        }

        foreach (var item in party.BusinessUnits)
        {
            Apply(item, RowOf(record.BusinessUnits, item.Id, record));
        }

        foreach (var item in party.FillingSites)
        {
            FillingSiteRecordMapper.Apply(item, RowOf(record.FillingSites, item.Id, record));
        }
    }

    private static void Apply(BusinessUnitAssignment item, PartyBusinessUnitRecord row)
    {
        row.BusinessUnitCode = item.BusinessUnitCode;
        row.PartyRoleId = item.RoleId;
        row.StatusId = (byte)item.Status.Id;
        row.Observations = item.Observations;
        row.EndedAt = item.Closure?.At;
        row.EndedBy = item.Closure?.By;
        (row.CreatedAt, row.CreatedBy) = (item.Audit.CreatedAt, item.Audit.CreatedBy);
        (row.UpdatedAt, row.UpdatedBy) = (item.Audit.UpdatedAt, item.Audit.UpdatedBy);
        SetValidity(row, item.Validity);

        // Un uso no se borra ni cambia de sistema: se añade o se le pone el día en que dejó de usarse.
        foreach (var use in item.Systems)
        {
            var current = row.Systems.Find(s => s.Id == use.Id);
            if (current is null)
            {
                current = new PartyBusinessUnitSystemRecord { Id = use.Id, TenantId = row.TenantId, AssignmentId = row.Id, ExternalSystemId = use.SystemId };
                row.Systems.Add(current);
            }

            current.InstanceCode = use.InstanceCode;
            current.AddedOn = use.AddedOn;
            current.RemovedOn = use.RemovedOn;
        }
    }

    private static void Apply(Establishment item, EstablishmentRecord row, DateTimeOffset now)
    {
        var (kind, name, address) = item.Data;
        row.Code = item.Code;
        row.KindCode = kind;
        row.Name = name;
        row.TaxEstablishmentCode = item.Data.TaxEstablishmentCode;
        row.IsPrincipal = item.Data.IsPrincipal;
        row.IsActive = item.IsActive;
        row.IsClosed = item.IsClosed;
        row.ClosedAt = item.Closure?.At;
        row.ClosedBy = item.Closure?.By;
        row.LocationId = item.Data.LocationId;
        if (row.GeoPlaceId != address?.GeoPlaceId)
        {
            row.PlacedAt = address?.GeoPlaceId is null ? null : now;
        }

        ApplyAddress(address, row);

        row.Purposes.RemoveAll(p => item.Purposes.All(kept => kept.Purpose.Id != p.PurposeId));
        foreach (var purpose in item.Purposes)
        {
            var current = row.Purposes.Find(p => p.PurposeId == purpose.Purpose.Id);
            if (current is null)
            {
                current = new EstablishmentPurposeRecord { EstablishmentId = row.Id, PurposeId = (byte)purpose.Purpose.Id, TenantId = row.TenantId };
                row.Purposes.Add(current);
            }

            current.IsDefault = purpose.IsDefault;
        }
    }

    private static BusinessUnitAssignment ToAssignment(PartyBusinessUnitRecord row) => new(
        row.Id, row.BusinessUnitCode, row.PartyRoleId, Of<AssignmentStatus>(row.StatusId), ValidityOf(row))
    {
        Observations = row.Observations,
        Systems = [.. row.Systems.OrderBy(s => s.AddedOn).ThenBy(s => s.Id)
            .Select(s => new SystemUse(s.Id, s.ExternalSystemId, s.InstanceCode, s.AddedOn) { RemovedOn = s.RemovedOn })],
        Closure = row.EndedAt is { } at ? new AssignmentClosure(at, row.EndedBy ?? string.Empty) : null,
        Audit = new PartAudit(row.CreatedAt, row.CreatedBy) { UpdatedAt = row.UpdatedAt, UpdatedBy = row.UpdatedBy },
    };

    private static Establishment ToEstablishment(EstablishmentRecord row) => new(
        row.Id,
        row.Code,
        new EstablishmentData(row.KindCode, row.Name, AddressOf(row))
        {
            LocationId = row.LocationId,
            TaxEstablishmentCode = row.TaxEstablishmentCode,
            IsPrincipal = row.IsPrincipal,
            Purposes = [.. row.Purposes.OrderBy(p => p.PurposeId).Select(p => new EstablishmentPurpose(Of<AddressPurpose>(p.PurposeId), p.IsDefault))],
        },
        row.IsActive)
    {
        Closure = row.IsClosed ? new EstablishmentClosure(row.ClosedAt!.Value, row.ClosedBy ?? string.Empty) : null,
    };

    /// <summary>Sin dirección propia, las columnas quedan nulas: está en su ubicación.</summary>
    private static void ApplyAddress(PostalAddress? address, EstablishmentRecord row)
    {
        row.AddressLine1 = address?.Line1;
        row.AddressLine2 = address?.Line2;
        row.AddressCountryCode = address?.CountryCode;
        row.GeoPlaceId = address?.GeoPlaceId;
        row.LocalityText = address?.LocalityText;
        row.AdministrativeAreaText = address?.AdministrativeAreaText;
        row.PostalCode = address?.PostalCode;
        row.AddressReference = address?.Reference;
    }

    private static PostalAddress? AddressOf(EstablishmentRecord row) => row.AddressLine1 is null ? null : new PostalAddress(row.AddressLine1, row.AddressCountryCode!)
    {
        Line2 = row.AddressLine2,
        GeoPlaceId = row.GeoPlaceId,
        LocalityText = row.LocalityText,
        AdministrativeAreaText = row.AdministrativeAreaText,
        PostalCode = row.PostalCode,
        Reference = row.AddressReference,
    };

    /// <summary>La fila de esa parte; si no existe, la crea con el mismo tenant que su Party.</summary>
    private static T RowOf<T>(List<T> rows, Guid id, PartyRecord owner)
        where T : PartyPartRecord, new()
    {
        var row = rows.Find(r => r.Id == id);
        if (row is null)
        {
            row = new T { Id = id, TenantId = owner.TenantId, PartyId = owner.Id };
            rows.Add(row);
        }

        return row;
    }

    internal static Validity ValidityOf(DatedPartRecord row) => new(row.ValidFrom, row.ValidTo);

    internal static void SetValidity(DatedPartRecord row, Validity validity) => (row.ValidFrom, row.ValidTo) = validity;

    internal static T Of<T>(byte id)
        where T : DomainEnumeration =>
        DomainEnumeration.FromValue<T>(id) ?? throw new InvalidOperationException($"Identificador {id} desconocido en {typeof(T).Name}.");
}
