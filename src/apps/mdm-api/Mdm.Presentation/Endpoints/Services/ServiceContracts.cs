using MediatR;
using Mdm.Application.Services;
using Mdm.Domain.Services;

namespace Mdm.Presentation.Endpoints.Services;

/// <summary>Parámetros comunes de un endpoint de un servicio, agrupados para <c>[AsParameters]</c>.</summary>
public readonly record struct ServiceCall(Guid ServiceId, HttpContext Http, ISender Sender)
{
    public CancellationToken Ct => Http.RequestAborted;
}

/// <summary>Parámetros de un endpoint sobre un uso del servicio; la ruta ya solo admite las clases que existen.</summary>
public readonly record struct ServiceUsageCall(Guid ServiceId, string UsageKind, HttpContext Http, ISender Sender)
{
    internal UsageKind Kind => ServiceCodes.UsageOf(UsageKind)!;

    internal ServiceCall Service => new(ServiceId, Http, Sender);
}

/// <summary>Parámetros de un endpoint sobre un tratamiento tributario de un uso.</summary>
public readonly record struct TaxTreatmentCall(Guid ServiceId, string UsageKind, Guid TaxTreatmentId, HttpContext Http, ISender Sender)
{
    internal TreatmentRef Target => new(ServiceCodes.UsageOf(UsageKind)!, TaxTreatmentId);

    internal ServiceCall Service => new(ServiceId, Http, Sender);
}

/// <summary>S-02 y S-04; el código y los usos solo cuentan en el alta.</summary>
public sealed record ServiceRequest(string? Code, string? Name, string? CategoryCode, string? UnitOfMeasureCode)
{
    public string? InvoiceDescription { get; init; }

    public string? AdditionalDataProfileCode { get; init; }

    public bool? IsIntegratedLogisticsService { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public IReadOnlyList<UsageInput>? Usages { get; init; }

    internal ServiceInput ToInput() => new(Name, CategoryCode, UnitOfMeasureCode)
    {
        InvoiceDescription = InvoiceDescription,
        AdditionalDataProfileCode = AdditionalDataProfileCode,
        IsIntegratedLogisticsService = IsIntegratedLogisticsService,
        ValidFrom = ValidFrom,
        ValidTo = ValidTo,
    };
}

/// <summary>S-06 y S-08.</summary>
public sealed record CommentRequest(string? Comment);

/// <summary>S-14.</summary>
public sealed record UpdateUsageRequest(string? RequiredSupplierRoleTypeCode);

/// <summary>S-13: el uso se identifica por su clase.</summary>
public sealed record UsageCreatedResponse(string Kind, long Version);
