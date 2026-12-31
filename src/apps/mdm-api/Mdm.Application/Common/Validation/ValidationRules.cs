namespace Mdm.Application.Common.Validation;

using FluentValidation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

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

    public static void MustBeOptionalReason<T>(this IRuleBuilder<T, string?> rule) =>
        rule.MustHold(v => LifecycleReason.CreateOptional(v).FirstErrorCode());

    public static IRuleBuilderOptions<T, Guid> MustBeId<T>(this IRuleBuilder<T, Guid> rule) => rule
        .NotEmpty().WithMessage(DomainErrors.Validation.IdRequired);

    public static IRuleBuilderOptions<T, long> MustBeExpectedVersion<T>(this IRuleBuilder<T, long> rule) => rule
        .GreaterThan(0).WithMessage(ApplicationErrors.Validation.ExpectedVersionInvalid);
}
