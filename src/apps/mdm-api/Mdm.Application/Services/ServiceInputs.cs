namespace Mdm.Application.Services;

using FluentValidation;
using Mdm.Application.Common;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>Tratamiento recibido; sin <c>ValidFrom</c>, desde hoy.</summary>
public sealed record TaxTreatmentInput(string? CountryCode, string? TaxAffectationTypeCode, string? DetractionCode = null)
{
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    internal TreatmentData ToData(DateOnly today) => new(
        CountryCode ?? string.Empty,
        (TaxAffectationTypeCode ?? string.Empty).Trim(),
        DomainGuards.NormalizeOptionalText(DetractionCode),
        new Validity(ValidFrom ?? today, ValidTo));
}

/// <summary>Uso recibido.</summary>
public sealed record UsageInput(string? Kind, string? RequiredSupplierRoleTypeCode = null)
{
    public IReadOnlyList<TaxTreatmentInput>? TaxTreatments { get; init; }

    internal NewUsage ToUsage(DateOnly today) => new(
        ServiceCodes.UsageOf(Kind)!,
        DomainGuards.NormalizeOptionalText(RequiredSupplierRoleTypeCode),
        [.. (TaxTreatments ?? []).Select(t => t.ToData(today))]);
}

/// <summary>Datos recibidos de un servicio. <c>IsIntegratedLogisticsService</c> nulo: no llegó.</summary>
public sealed record ServiceInput(string? Name, string? CategoryCode, string? UnitOfMeasureCode)
{
    public string? InvoiceDescription { get; init; }

    public string? AdditionalDataProfileCode { get; init; }

    public bool? IsIntegratedLogisticsService { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    internal ServiceData ToData() => new((Name ?? string.Empty).Trim(), (CategoryCode ?? string.Empty).Trim(), (UnitOfMeasureCode ?? string.Empty).Trim())
    {
        InvoiceDescription = DomainGuards.NormalizeOptionalText(InvoiceDescription),
        AdditionalDataProfileCode = DomainGuards.NormalizeOptionalText(AdditionalDataProfileCode),
        IsIntegrated = IsIntegratedLogisticsService ?? false,
        ValidFrom = ValidFrom,
        ValidTo = ValidTo,
    };
}

/// <summary>Nombres públicos (exactos, como en el contrato) de las enumeraciones del servicio.</summary>
public static class ServiceCodes
{
    private static readonly Dictionary<string, UsageKind> Kinds = new[] { UsageKind.SALE, UsageKind.PURCHASE }.ToDictionary(k => k.Name);

    private static readonly Dictionary<string, ServiceStatus> Statuses =
        new[] { ServiceStatus.Draft, ServiceStatus.Active, ServiceStatus.Blocked, ServiceStatus.Discontinued, ServiceStatus.Discarded }.ToDictionary(s => s.Name);

    public static UsageKind? UsageOf(string? name) => Kinds.GetValueOrDefault(name ?? string.Empty);

    public static ServiceStatus? StatusOf(string? name) => Statuses.GetValueOrDefault(name ?? string.Empty);
}

internal static class ServiceValidationRules
{
    public const int CommentMaxLength = 500;

    /// <summary>Id del servicio, versión esperada y motivo: comunes a toda escritura con <c>If-Match</c>.</summary>
    public static void AddWriteRules<T>(this AbstractValidator<T> validator)
        where T : IServiceWriteCommand
    {
        validator.RuleFor(c => c.ServiceId).MustBeId();
        validator.RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        validator.RuleFor(c => c.Reason).MustBeOptionalReason();
    }

    public static void MustBeComment<T>(this IRuleBuilder<T, string?> rule) =>
        rule.Must(c => c is null || c.Trim().Length <= CommentMaxLength).WithMessage(ServiceErrors.Validation.CommentTooLong);
}

internal sealed class UsageInputValidator : AbstractValidator<UsageInput>
{
    public UsageInputValidator(BusinessClock clock)
    {
        // Sin una clase legible no hay uso que preguntarle al dominio.
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(u => u.Kind).Must(k => ServiceCodes.UsageOf(k) is not null).WithMessage(ServiceErrors.Validation.UsageKindInvalid);
        RuleForEach(u => u.TaxTreatments).NotNull().WithMessage(ServiceErrors.Validation.AffectationRequired);
        RuleFor(u => u).MustHold(u => Service.CheckForm(u.ToUsage(clock.Today)));
    }
}
