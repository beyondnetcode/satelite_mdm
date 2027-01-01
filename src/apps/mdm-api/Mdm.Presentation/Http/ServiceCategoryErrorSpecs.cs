using System.Collections.Frozen;
using Mdm.Domain.ServiceCategories;

namespace Mdm.Presentation.Http;

/// <summary>Errores de las categorías de servicio (SC-06 a SC-10 de API-MDM-004).</summary>
internal static class ServiceCategoryErrorSpecs
{
    public static readonly FrozenDictionary<string, ProblemSpec> All = Build().ToFrozenDictionary(s => s.Key, s => s.Value, StringComparer.Ordinal);

    private static IEnumerable<KeyValuePair<string, ProblemSpec>> Build() => new (string Code, int Status, string Title, string Detail)[]
    {
        (ServiceCategoryErrors.CodeInvalid, StatusCodes.Status422UnprocessableEntity, "El código de la categoría no es válido", "Empieza por letra y tiene de 2 a 50 letras, dígitos o guiones bajos."),
        (ServiceCategoryErrors.CodeImmutable, StatusCodes.Status422UnprocessableEntity, "El código no se puede cambiar", "El código del cuerpo tiene que ser el de la categoría."),
        (ServiceCategoryErrors.CodeNotUnique, StatusCodes.Status409Conflict, "El código ya está en uso", "Otra categoría, aunque esté desactivada, usa ese código."),
        (ServiceCategoryErrors.AlreadyActive, StatusCodes.Status409Conflict, "La categoría ya está activa", "La categoría no está desactivada."),
        (ServiceCategoryErrors.AlreadyInactive, StatusCodes.Status409Conflict, "La categoría ya está desactivada", "La categoría ya se encuentra desactivada."),
    }
    .Select(s => new KeyValuePair<string, ProblemSpec>(s.Code, new ProblemSpec(s.Status, s.Code, s.Title, s.Detail)))
    .Append(new(ServiceCategoryErrors.NotFound, new ProblemSpec(
        StatusCodes.Status404NotFound, "common.not_found", "Recurso no encontrado", "Ninguna categoría de servicio tiene ese código.")));
}
