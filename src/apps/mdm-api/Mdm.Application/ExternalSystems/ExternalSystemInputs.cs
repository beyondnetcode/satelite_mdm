namespace Mdm.Application.ExternalSystems;

using FluentValidation;
using Mdm.Application.Common.Validation;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;

/// <summary>Instancia o tipo de objeto recibido. Sin <c>IsActive</c>, activo; <c>AppliesTo</c> solo cuenta en un tipo.</summary>
public sealed record ExternalSystemEntryInput(string? Code, string? Name)
{
    public bool? IsActive { get; init; }

    public IReadOnlyList<string?>? AppliesTo { get; init; }

    internal ExternalSystemInstance ToInstance() => new(ExternalSystemCodes.NormalizeEntry(Code), Trimmed, IsActive ?? true);

    internal ExternalSystemObjectType ToObjectType() =>
        new(ExternalSystemCodes.NormalizeEntry(Code), Trimmed, IsActive ?? true, ExternalObjectKindNames.Parse(AppliesTo));

    private string Trimmed => (Name ?? string.Empty).Trim();
}

/// <summary>Datos de un sistema externo recibidos. Las listas ausentes son vacías; el origen y si admite referencias, los que ya tenía.</summary>
public sealed record ExternalSystemInput(string? Name)
{
    public string? Description { get; init; }

    public IReadOnlyList<ExternalSystemEntryInput?>? Instances { get; init; }

    public IReadOnlyList<ExternalSystemEntryInput?>? ObjectTypes { get; init; }

    public string? Origin { get; init; }

    public bool? AcceptsReferences { get; init; }

    /// <param name="current">Los datos que se cambian; nulo en el alta, donde el origen es de un cliente y se admiten referencias.</param>
    internal ExternalSystemData ToData(ExternalSystemData? current = null) => new(
        (Name ?? string.Empty).Trim(),
        SystemOrigin.Find(Origin) ?? current?.Origin ?? SystemOrigin.CUSTOMER,
        AcceptsReferences ?? current?.AcceptsReferences ?? true)
    {
        Description = DomainGuards.NormalizeOptionalText(Description),
        Instances = [.. Entries(Instances).Select(i => i.ToInstance())],
        ObjectTypes = [.. Entries(ObjectTypes).Select(t => t.ToObjectType())],
    };

    private static IEnumerable<ExternalSystemEntryInput> Entries(IReadOnlyList<ExternalSystemEntryInput?>? entries) =>
        (entries ?? []).Select(e => e ?? new ExternalSystemEntryInput(null, null));
}

/// <summary>
/// Lo que responde 400. El dominio devuelve también, por el mismo sitio, los códigos mal escritos, que son 422: esos los da el agregado,
/// después de comprobar que el sistema existe y su versión.
/// </summary>
internal sealed class ExternalSystemInputValidator : AbstractValidator<ExternalSystemInput>
{
    public ExternalSystemInputValidator()
    {
        RuleFor(s => s.Origin).Must(o => o is null || SystemOrigin.Find(o) is not null).WithMessage(ExternalSystemErrors.Validation.OriginInvalid);
        RuleFor(s => s).MustHold(s => ExternalSystemDetails.Create(s.ToData()).FirstErrorCode() is { } error && error.StartsWith("validation.", StringComparison.Ordinal)
            ? error
            : null);
    }
}
