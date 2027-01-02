using BeyondNetCode.Shell.Ddd;
using Mdm.Application.Services.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Traducción entre el agregado Service, sus filas y lo que se lee de ellas.</summary>
internal static class ServiceRecordMapper
{
    public static Service ToService(ServiceRecord record, IReadOnlyList<string> draftEditors) => Service.Load(new ServiceSnapshot(
        record.Id,
        record.Code,
        new ServiceData(record.Name, record.CategoryCode, record.UnitOfMeasureCode)
        {
            InvoiceDescription = record.InvoiceDescription,
            AdditionalDataProfileCode = record.AdditionalDataProfileCode,
            IsIntegrated = record.IsIntegratedLogisticsService,
            ValidFrom = record.ValidFrom,
            ValidTo = record.ValidTo,
        },
        Of<ServiceStatus>(record.StatusId))
    {
        Audit = AuditMapper.ToProps(record),
        Version = record.Version,
        Usages = [.. record.Usages.OrderBy(u => u.KindId).Select(ToUsage)],
        Request = record.ActivationPendingBy is null
            ? null
            : new ActivationRequest(record.ActivationPendingBy, record.ActivationPendingAt!.Value, record.ActivationPendingComment),
        Activation = record.FirstActivatedAt is { } at ? new FirstActivation(at, record.ActivatedBy!, record.ActivationRequestedBy!) : null,
        DraftEditors = draftEditors,
    });

    /// <summary>Vuelca el agregado sobre su fila, nueva o rastreada: EF emite solo lo que cambió.</summary>
    public static void Apply(Service service, ServiceRecord record)
    {
        var data = service.Data;
        record.Code = service.Code.GetValue();
        record.Name = data.Name;
        record.InvoiceDescription = data.InvoiceDescription;
        record.CategoryCode = data.CategoryCode;
        record.UnitOfMeasureCode = data.UnitOfMeasureCode;
        record.AdditionalDataProfileCode = data.AdditionalDataProfileCode;
        record.IsIntegratedLogisticsService = data.IsIntegrated;
        record.ValidFrom = data.ValidFrom;
        record.ValidTo = data.ValidTo;
        record.StatusId = (byte)service.Status.Id;
        ApplyActivation(service, record);
        record.Version = service.Version;
        AuditMapper.Apply(service.Audit.GetValue(), record);

        record.Usages.RemoveAll(row => service.Usages.All(u => u.Kind.Id != row.KindId));
        foreach (var usage in service.Usages)
        {
            Apply(usage, record);
        }
    }

    public static ServiceHistoryRecord ToHistory(ServiceEvent happened, ServiceRecord owner) => new()
    {
        ServiceId = owner.Id,
        TenantId = owner.TenantId,
        Version = happened.Version,
        EventType = happened.Type,
        OccurredAt = happened.OccurredAt,
        Actor = happened.Actor,
        Reason = happened.Detail.Reason,
        Comment = happened.Detail.Comment,
        UsageKindId = (byte?)happened.Detail.Usage?.Id,
        TaxTreatmentId = happened.Detail.TreatmentId,
    };

    public static ServiceDto ToDto(ServiceRecord row, DateOnly day, IReadOnlyList<string> draftEditors) => new(row.Id, row.Code, row.Name, Of<ServiceStatus>(row.StatusId).Name, row.Version)
    {
        InvoiceDescription = row.InvoiceDescription,
        CategoryCode = row.CategoryCode,
        UnitOfMeasureCode = row.UnitOfMeasureCode,
        AdditionalDataProfileCode = row.AdditionalDataProfileCode,
        IsIntegratedLogisticsService = row.IsIntegratedLogisticsService,
        ValidFrom = row.ValidFrom,
        ValidTo = row.ValidTo,
        IsCurrent = IsCurrent(row, day),
        Usages =
        [
            .. row.Usages.OrderBy(u => u.KindId).Select(u => new ServiceUsageDto(
                Of<UsageKind>(u.KindId).Name, Of<UsageStatus>(u.StatusId).Name, u.RequiredSupplierRoleTypeCode, u.EverActivated, ToTreatments(u, day))),
        ],
        ActivationRequest = row.ActivationPendingBy is null
            ? null
            : new ActivationRequestDto(row.ActivationPendingBy, row.ActivationPendingAt!.Value, row.ActivationPendingComment) { EditedBy = draftEditors },
        FirstActivatedAt = row.FirstActivatedAt,
        ActivatedBy = row.ActivatedBy,
        ActivationRequestedBy = row.ActivationRequestedBy,
        CreatedAt = row.CreatedAt,
        CreatedBy = row.CreatedBy,
        UpdatedAt = row.UpdatedAt,
        UpdatedBy = row.UpdatedBy,
    };

    public static ServiceSummaryDto ToSummary(ServiceRecord row, DateOnly day, bool withTreatments) =>
        new(row.Id, row.Code, row.Name, Of<ServiceStatus>(row.StatusId).Name, row.Version)
        {
            CategoryCode = row.CategoryCode,
            UnitOfMeasureCode = row.UnitOfMeasureCode,
            AdditionalDataProfileCode = row.AdditionalDataProfileCode,
            IsIntegratedLogisticsService = row.IsIntegratedLogisticsService,
            ValidFrom = row.ValidFrom,
            ValidTo = row.ValidTo,
            IsCurrent = IsCurrent(row, day),
            Usages =
            [
                .. row.Usages.OrderBy(u => u.KindId).Select(u => new ServiceUsageSummaryDto(
                    Of<UsageKind>(u.KindId).Name, Of<UsageStatus>(u.StatusId).Name, u.RequiredSupplierRoleTypeCode)
                {
                    TaxTreatments = withTreatments ? ToTreatments(u, day) : null,
                }),
            ],
            ActivationPending = row.ActivationPendingBy is not null,
            FirstActivatedAt = row.FirstActivatedAt,
            UpdatedAt = row.UpdatedAt,
        };

    public static ServiceHistoryEntryDto ToEntry(ServiceHistoryRecord row) => new(row.EventType, row.Version, row.OccurredAt, row.Actor)
    {
        Reason = row.Reason,
        Comment = row.Comment,
        UsageKind = row.UsageKindId is { } kind ? Of<UsageKind>(kind).Name : null,
        TaxTreatmentId = row.TaxTreatmentId,
    };

    private static void ApplyActivation(Service service, ServiceRecord record)
    {
        record.ActivationPendingBy = service.Request?.RequestedBy;
        record.ActivationPendingAt = service.Request?.RequestedAt;
        record.ActivationPendingComment = service.Request?.Comment;
        record.FirstActivatedAt = service.Activation?.At;
        record.ActivatedBy = service.Activation?.ApprovedBy;
        record.ActivationRequestedBy = service.Activation?.RequestedBy;
    }

    private static void Apply(ServiceUsage usage, ServiceRecord owner)
    {
        var row = owner.Usages.Find(u => u.KindId == usage.Kind.Id);
        if (row is null)
        {
            row = new ServiceUsageRecord { Id = Guid.NewGuid(), ServiceId = owner.Id, TenantId = owner.TenantId, KindId = (byte)usage.Kind.Id };
            owner.Usages.Add(row);
        }

        row.StatusId = (byte)usage.Status.Id;
        row.RequiredSupplierRoleTypeCode = usage.SupplierRoleTypeCode;
        row.EverActivated = usage.EverActivated;
        row.TaxTreatments.RemoveAll(t => usage.FindTreatment(t.Id) is null);
        foreach (var treatment in usage.Treatments)
        {
            var current = row.TaxTreatments.Find(t => t.Id == treatment.Id);
            if (current is null)
            {
                current = new ServiceTaxTreatmentRecord { Id = treatment.Id, TenantId = owner.TenantId, ServiceId = owner.Id, KindId = row.KindId };
                row.TaxTreatments.Add(current);
            }

            (current.CountryCode, current.TaxAffectationTypeCode, current.DetractionCode, _) = treatment.Data;
            (current.ValidFrom, current.ValidTo) = treatment.Data.Validity;
        }

        // Una asociación no se quita: se termina.
        foreach (var assignment in usage.Assignments)
        {
            Apply(assignment, row);
        }
    }

    private static void Apply(UsageAssignment assignment, ServiceUsageRecord owner)
    {
        var row = owner.Assignments.Find(a => a.Id == assignment.Id);
        if (row is null)
        {
            row = new ServiceUsageAssignmentRecord
            {
                Id = assignment.Id,
                TenantId = owner.TenantId,
                ServiceId = owner.ServiceId,
                KindId = owner.KindId,
                CreatedAt = assignment.CreatedAt,
                CreatedBy = assignment.CreatedBy,
            };
            owner.Assignments.Add(row);
        }

        (row.PartyId, row.BusinessUnitCode) = assignment.Target;
        (row.ValidFrom, row.ValidTo) = assignment.Validity;
        row.StatusId = (byte)assignment.Status.Id;
        (row.EndedAt, row.EndedBy, row.EndReason) = (assignment.Closure?.At, assignment.Closure?.By, assignment.Closure?.Reason);
    }

    private static ServiceUsage ToUsage(ServiceUsageRecord row) => new(
        Of<UsageKind>(row.KindId), Of<UsageStatus>(row.StatusId), row.RequiredSupplierRoleTypeCode, row.EverActivated)
    {
        Treatments =
        [
            .. InOrder(row).Select(t => new TaxTreatment(
                t.Id, new TreatmentData(t.CountryCode, t.TaxAffectationTypeCode, t.DetractionCode, new Validity(t.ValidFrom, t.ValidTo)))),
        ],
        Assignments = [.. row.Assignments.OrderBy(a => a.CreatedAt).ThenBy(a => a.Id).Select(ToAssignment)],
    };

    public static UsageAssignment ToAssignment(ServiceUsageAssignmentRecord row) => new(
        row.Id, new CompanyUnit(row.PartyId, row.BusinessUnitCode), Of<AssignmentStatus>(row.StatusId), new Validity(row.ValidFrom, row.ValidTo))
    {
        Closure = row.EndedAt is { } at ? new UsageAssignmentClosure(at, row.EndedBy!, row.EndReason) : null,
        CreatedAt = row.CreatedAt,
        CreatedBy = row.CreatedBy,
    };

    private static List<TaxTreatmentDto> ToTreatments(ServiceUsageRecord row, DateOnly day) =>
    [
        .. InOrder(row).Select(t => new TaxTreatmentDto(
            t.Id, t.CountryCode, t.TaxAffectationTypeCode, t.DetractionCode, t.ValidFrom, t.ValidTo, new Validity(t.ValidFrom, t.ValidTo).Includes(day))),
    ];

    private static IOrderedEnumerable<ServiceTaxTreatmentRecord> InOrder(ServiceUsageRecord row) =>
        row.TaxTreatments.OrderBy(t => t.CountryCode, StringComparer.Ordinal).ThenBy(t => t.ValidFrom).ThenBy(t => t.Id);

    private static bool IsCurrent(ServiceRecord row, DateOnly day) =>
        row.StatusId == ServiceStatus.Active.Id && row.ValidFrom is { } from && new Validity(from, row.ValidTo).Includes(day);

    public static T Of<T>(byte id)
        where T : DomainEnumeration =>
        DomainEnumeration.FromValue<T>(id) ?? throw new InvalidOperationException($"Identificador {id} desconocido en {typeof(T).Name}.");
}
