namespace Mdm.Domain.Services;

/// <summary>
/// Código del servicio (<c>SU-SRV-03</c>): único en su tenant para siempre. Se normaliza al crearse: sin espacios en los extremos, en mayúsculas y
/// con un guion en lugar de cada hueco, de modo que «dist z5» y «DIST-Z5» son el mismo.
/// </summary>
public sealed class ServiceCode : StringValueObject
{
    public const int MaxLength = 20;

    private ServiceCode(string value) : base(value)
    {
    }

    public static ServiceCode Create(string? value) =>
        new(string.Join('-', (value ?? string.Empty).ToUpperInvariant().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)));

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new ServiceCodeValidator(this));
    }
}
