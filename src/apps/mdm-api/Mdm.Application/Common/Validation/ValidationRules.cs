namespace Mdm.Application.Common.Validation;

using FluentValidation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Organization.Tenant.Branch;

/// <summary>
/// Reglas de las peticiones. La forma de un dato la define el dominio: aquí solo se le pregunta (<see cref="MustHold"/>), para responder
/// 400 antes de leer la base. Son propias de la petición las que el dominio no ve: identificadores de la ruta, versión esperada y
/// literales. El mensaje de cada regla es el código estable del error.
/// </summary>
internal static class ValidationRules
{
    /// <summary>El valor vale si el dominio no le encuentra ningún error; si no, responde con su código.</summary>
    public static void MustHold<T, TValue>(this IRuleBuilder<T, TValue> rule, Func<TValue, string?> errorOf) => rule.Custom((value, context) =>
    {
        if (errorOf(value) is { } error)
        {
            context.AddFailure(error);
        }
    });

    public static void MustBeCode<T>(this IRuleBuilder<T, string?> rule) => rule.MustHold(v => Code.Create(v).FirstErrorCode());

    public static void MustBeName<T>(this IRuleBuilder<T, string?> rule) => rule.MustHold(v => Name.Create(v).FirstErrorCode());

    public static void MustBeOptionalCompanyReference<T>(this IRuleBuilder<T, string?> rule) =>
        rule.MustHold(v => v is null ? null : CompanyReference.Create(v).FirstErrorCode());

    public static void MustBeOptionalReason<T>(this IRuleBuilder<T, string?> rule) =>
        rule.MustHold(v => LifecycleReason.CreateOptional(v).FirstErrorCode());

    /// <summary>Un identificador opcional, si llega, identifica algo.</summary>
    public static IRuleBuilderOptions<T, Guid?> MustBeOptionalId<T>(this IRuleBuilder<T, Guid?> rule) => rule
        .Must(v => v != Guid.Empty).WithMessage(DomainErrors.Validation.IdRequired);

    public static IRuleBuilderOptions<T, string> MustBeOrganizationType<T>(this IRuleBuilder<T, string> rule) => rule
        .Must(v => OrganizationTypes.TryParse(v, out _)).WithMessage(ApplicationErrors.Validation.OrganizationTypeInvalid);

    public static IRuleBuilderOptions<T, Guid> MustBeId<T>(this IRuleBuilder<T, Guid> rule) => rule
        .NotEmpty().WithMessage(DomainErrors.Validation.IdRequired);

    public static IRuleBuilderOptions<T, long> MustBeExpectedVersion<T>(this IRuleBuilder<T, long> rule) => rule
        .GreaterThan(0).WithMessage(ApplicationErrors.Validation.ExpectedVersionInvalid);
}
