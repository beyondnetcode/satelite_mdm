using System.Text.Json;
using Mdm.Domain.Geography;
using Mdm.Domain.Locations;
using Mdm.Domain.Services;
using PartyAssignmentStatus = Mdm.Domain.Parties.AssignmentStatus;
using Mdm.Infrastructure.Persistence;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Messaging;

/// <summary>
/// Estado completo de un lugar en <c>mdm.place.state</c>. Cada registro sustituye al anterior de su clave, y <c>Sequence</c> crece con cada
/// cambio: quien ya tiene una mayor o igual descarta el que llega.
/// </summary>
public sealed record PlaceState(Guid PlaceId, long Sequence, string Type, string Status, string CountryCode)
{
    public int? Level { get; init; }

    public Guid? ParentId { get; init; }

    public required string Path { get; init; }

    public required string OfficialName { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    /// <summary>Solo en uno histórico: los lugares que quedaron en su sitio.</summary>
    public IReadOnlyList<Guid> SuccessorIds { get; init; } = [];

    public IReadOnlyList<PlaceNameState> Names { get; init; } = [];

    public IReadOnlyList<PlaceCodeState> Codes { get; init; } = [];

    /// <summary>Solo en un puerto u otro lugar de comercio.</summary>
    public TradeLocationState? TradeLocation { get; init; }

    public PointState? Point { get; init; }

    /// <summary><c>InternalOnly</c> si alguna de sus fuentes lo es: el dato no sale de la suite (D-048).</summary>
    public required string Redistribution { get; init; }

    public DateTimeOffset UpdatedAt { get; init; }
}

public sealed record PlaceNameState(string Name, string LanguageCode, string Kind, DateOnly? ValidFrom, DateOnly? ValidTo);

public sealed record PlaceCodeState(string SchemeCode, string Value, DateOnly? ValidFrom, DateOnly? ValidTo);

public sealed record TradeLocationState(string UnLocode, IReadOnlyList<string> Functions, string? UneceStatus, string? IataCode, bool UsableInTradeDocuments);

public sealed record PointState(decimal Latitude, decimal Longitude, string Precision)
{
    /// <summary>Solo en una ubicación: cómo se obtuvo.</summary>
    public string? Source { get; init; }

    /// <summary>Solo en uno geocodificado: de quién es. Quien lo muestre debe mostrar su atribución (ADR-MDM-004).</summary>
    public string? SourceCode { get; init; }
}

/// <summary>Estado completo de una ubicación en <c>mdm.location.state</c>. La clave desaparece si se borran los datos del tenant.</summary>
public sealed record LocationState(Guid LocationId, Guid TenantId, long Sequence, string Code, string Name)
{
    public required string TypeCode { get; init; }

    public required string Status { get; init; }

    public required string CountryCode { get; init; }

    /// <summary>Su lugar en <c>mdm.place.state</c>.</summary>
    public Guid? GeoPlaceId { get; init; }

    public Guid? ParentLocationId { get; init; }

    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public LocationAddressState? Address { get; init; }

    public PointState? Point { get; init; }

    public IReadOnlyList<LocationIdentifierState> Identifiers { get; init; } = [];

    public DateTimeOffset UpdatedAt { get; init; }
}

public sealed record LocationAddressState(string Line1)
{
    public string? Line2 { get; init; }

    public string? LocalityText { get; init; }

    public string? AdministrativeAreaText { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }
}

public sealed record LocationIdentifierState(string SchemeCode, string Value, Guid? ExternalSystemId, DateOnly ValidFrom, DateOnly? ValidTo);

/// <summary>
/// Estado completo de un servicio en <c>mdm.service.state</c>, con los nombres de <c>ServiceEvent</c> (API-MDM-004). <see cref="Sequence"/> es la
/// versión del servicio. No dice quién lo cambió, y su tenant va en la cabecera. La clave desaparece si se borran los datos del tenant.
/// </summary>
public sealed record ServiceState(Guid MdmReferenceId, long Sequence, string Code, string Name, string Status)
{
    public int SchemaVersion { get; } = 2;

    public string? InvoiceDescription { get; init; }

    public required string CategoryCode { get; init; }

    public required string UnitOfMeasureCode { get; init; }

    public string? AdditionalDataProfileCode { get; init; }

    public bool IsIntegratedLogisticsService { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public DateTimeOffset? FirstActivatedAt { get; init; }

    public IReadOnlyList<ServiceUsageState> Usages { get; init; } = [];

    public DateTimeOffset OccurredAt { get; init; }
}

public sealed record ServiceUsageState(Guid MdmReferenceId, string Kind, string Status, string? RequiredSupplierRoleTypeCode)
{
    public IReadOnlyList<ServiceTaxTreatmentState> TaxTreatments { get; init; } = [];

    /// <summary>Todas, también las terminadas: una baja se lee de su estado, no de su ausencia.</summary>
    public IReadOnlyList<ServiceUsageAssignmentState> Assignments { get; init; } = [];
}

public sealed record ServiceTaxTreatmentState(Guid MdmReferenceId, string CountryCode, string TaxAffectationTypeCode, string? DetractionCode)
{
    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }
}

public sealed record ServiceUsageAssignmentState(Guid MdmReferenceId, Guid PartyMdmReferenceId, string PartyCode, string BusinessUnitCode, string Status)
{
    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }
}

/// <summary>De fila a mensaje del outbox.</summary>
public static class StateEvents
{
    public const string PlaceStateType = "mdm.place.state";
    public const string LocationStateType = "mdm.location.state";

    /// <summary>La ubicación se borró: el mensaje no lleva cuerpo.</summary>
    public const string LocationRemovedType = "mdm.location.removed";

    public const string ServiceStateType = "mdm.service.state";

    /// <summary>El servicio se borró: el mensaje no lleva cuerpo.</summary>
    public const string ServiceRemovedType = "mdm.service.removed";

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>El lugar debe venir con sus nombres, códigos (con esquema y fuente), funciones y sucesores.</summary>
    public static OutboxMessageRecord Of(GeoPlaceRecord row, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(row);
        return Message(new OutboxMessageRecord { Stream = OutboxStreams.Place, Type = PlaceStateType, Key = row.Id.ToString(), Payload = JsonSerializer.Serialize(StateOf(row), Json) }, now);
    }

    /// <summary>La ubicación debe venir con sus identificadores.</summary>
    public static OutboxMessageRecord Of(LocationRecord row, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(row);
        return Message(
            new OutboxMessageRecord
            {
                Stream = OutboxStreams.Location,
                Type = LocationStateType,
                Key = row.Id.ToString(),
                TenantId = row.TenantId,
                Payload = JsonSerializer.Serialize(StateOf(row), Json),
            },
            now);
    }

    /// <summary>El servicio debe venir con sus usos, sus tratamientos y sus asociaciones, cada una con su empresa.</summary>
    public static OutboxMessageRecord Of(ServiceRecord row, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(row);
        return Message(
            new OutboxMessageRecord
            {
                Stream = OutboxStreams.Service,
                Type = ServiceStateType,
                Key = row.Id.ToString(),
                TenantId = row.TenantId,
                Payload = JsonSerializer.Serialize(StateOf(row), Json),
            },
            now);
    }

    public static OutboxMessageRecord LocationRemoved(Guid tenantId, Guid locationId, DateTimeOffset now) => Message(
        new OutboxMessageRecord { Stream = OutboxStreams.Location, Type = LocationRemovedType, Key = locationId.ToString(), TenantId = tenantId }, now);

    public static OutboxMessageRecord ServiceRemoved(Guid tenantId, Guid serviceId, DateTimeOffset now) => Message(
        new OutboxMessageRecord { Stream = OutboxStreams.Service, Type = ServiceRemovedType, Key = serviceId.ToString(), TenantId = tenantId }, now);

    private static OutboxMessageRecord Message(OutboxMessageRecord message, DateTimeOffset now)
    {
        message.EventId = Guid.NewGuid();
        message.OccurredAt = now;
        return message;
    }

    private static PlaceState StateOf(GeoPlaceRecord row)
    {
        var sources = row.Names.Select(n => n.Source).Concat(row.Codes.Select(c => c.Source)).ToList();
        var trade = PlaceMapper.ToTradeLocation(row);
        return new PlaceState(
            row.Id, row.Version, ReferenceNames.Of<PlaceType>(row.TypeId), ReferenceNames.Of<PlaceStatus>(row.StatusId), row.Path.Split('/', 2)[0])
        {
            Level = row.LevelOrder,
            ParentId = row.ParentId,
            Path = row.Path,
            OfficialName = row.OfficialName,
            ValidFrom = row.ValidFrom,
            ValidTo = row.ValidTo,
            SuccessorIds = [.. row.Successors.Select(s => s.SuccessorId).Order()],
            Names = [.. row.Names.OrderBy(n => n.KindId).ThenBy(n => n.LanguageCode, StringComparer.Ordinal).ThenBy(n => n.ValidTo ?? DateOnly.MaxValue)
                .Select(n => new PlaceNameState(n.Name, n.LanguageCode, ReferenceNames.Of<PlaceNameKind>(n.KindId), n.ValidFrom, n.ValidTo))],
            Codes = [.. row.Codes.OrderBy(c => c.Scheme.Code, StringComparer.Ordinal).ThenBy(c => c.ValidTo ?? DateOnly.MaxValue)
                .Select(c => new PlaceCodeState(c.Scheme.Code, c.Value, c.ValidFrom, c.ValidTo))],
            TradeLocation = trade is null ? null : new TradeLocationState(trade.UnLocode, trade.Functions, trade.UneceStatus, trade.IataCode, trade.UsableInTradeDocuments),
            Point = PointOf(row.Latitude, row.Longitude, row.PointPrecisionId),
            Redistribution = RedistributionOf(sources),
            UpdatedAt = row.UpdatedAt ?? row.CreatedAt,
        };
    }

    private static LocationState StateOf(LocationRecord row) => new(row.Id, row.TenantId, row.Version, row.Code, row.Name)
    {
        TypeCode = row.TypeCode,
        Status = ReferenceNames.Of<LocationStatus>(row.StatusId),
        CountryCode = row.CountryCode,
        GeoPlaceId = row.GeoPlaceId,
        ParentLocationId = row.ParentLocationId,
        ValidFrom = row.ValidFrom,
        ValidTo = row.ValidTo,
        Address = row.AddressLine1 is not { } line1 ? null : new LocationAddressState(line1)
        {
            Line2 = row.AddressLine2,
            LocalityText = row.LocalityText,
            AdministrativeAreaText = row.AdministrativeAreaText,
            PostalCode = row.PostalCode,
            Reference = row.AddressReference,
        },
        Point = PointOf(row.Latitude, row.Longitude, row.PointPrecisionId) is not { } point ? null : point with
        {
            Source = ReferenceNames.Of<GeoPointSource>(row.PointSourceId!.Value),
            SourceCode = row.PointSourceCode,
        },
        Identifiers = [.. row.Identifiers.OrderBy(i => i.Scheme, StringComparer.Ordinal).ThenBy(i => i.ValidFrom).ThenBy(i => i.Id)
            .Select(i => new LocationIdentifierState(i.Scheme, i.Value, i.ExternalSystemId, i.ValidFrom, i.ValidTo))],
        UpdatedAt = row.UpdatedAt ?? row.CreatedAt,
    };

    private static ServiceState StateOf(ServiceRecord row) => new(row.Id, row.Version, row.Code, row.Name, ReferenceNames.Of<ServiceStatus>(row.StatusId))
    {
        InvoiceDescription = row.InvoiceDescription,
        CategoryCode = row.CategoryCode,
        UnitOfMeasureCode = row.UnitOfMeasureCode,
        AdditionalDataProfileCode = row.AdditionalDataProfileCode,
        IsIntegratedLogisticsService = row.IsIntegratedLogisticsService,
        ValidFrom = row.ValidFrom,
        ValidTo = row.ValidTo,
        FirstActivatedAt = row.FirstActivatedAt,
        Usages = [.. row.Usages.OrderBy(u => u.KindId).Select(StateOf)],
        OccurredAt = row.UpdatedAt ?? row.CreatedAt,
    };

    private static ServiceUsageState StateOf(ServiceUsageRecord row) =>
        new(row.Id, ReferenceNames.Of<UsageKind>(row.KindId), ReferenceNames.Of<UsageStatus>(row.StatusId), row.RequiredSupplierRoleTypeCode)
        {
            TaxTreatments = [.. row.TaxTreatments.OrderBy(t => t.CountryCode, StringComparer.Ordinal).ThenBy(t => t.ValidFrom).ThenBy(t => t.Id)
                .Select(t => new ServiceTaxTreatmentState(t.Id, t.CountryCode, t.TaxAffectationTypeCode, t.DetractionCode) { ValidFrom = t.ValidFrom, ValidTo = t.ValidTo })],
            Assignments = [.. row.Assignments.OrderBy(a => a.Party.Code, StringComparer.Ordinal).ThenBy(a => a.BusinessUnitCode, StringComparer.Ordinal)
                .ThenBy(a => a.ValidFrom).ThenBy(a => a.Id)
                .Select(a => new ServiceUsageAssignmentState(a.Id, a.PartyId, a.Party.Code, a.BusinessUnitCode, ReferenceNames.Of<PartyAssignmentStatus>(a.StatusId))
                {
                    ValidFrom = a.ValidFrom,
                    ValidTo = a.ValidTo,
                })],
        };

    private static PointState? PointOf(decimal? latitude, decimal? longitude, byte? precision) =>
        latitude is { } lat && longitude is { } lon && precision is { } id ? new PointState(lat, lon, ReferenceNames.Of<GeoPrecision>(id)) : null;

    /// <summary>La más restrictiva de sus fuentes.</summary>
    private static string RedistributionOf(IReadOnlyList<SourceLicenseRecord> sources)
    {
        Redistribution[] strictest = [Redistribution.InternalOnly, Redistribution.RedistributableWithAttribution];
        return (Array.Find(strictest, r => sources.Any(s => s.RedistributionId == r.Id)) ?? Redistribution.Redistributable).Name;
    }
}
