namespace Mdm.Domain.Geography;

/// <summary>De dónde sale un dato: el código de su fuente y, si lo dice, la versión de la publicación.</summary>
public sealed record SourceCitation(string Code, string? Version);

/// <summary>Fuente con código, y con código y versión dentro de su longitud. Que MDM la conozca lo dice el catálogo.</summary>
public sealed class SourceReference : ValueObject<SourceCitation>
{
    public const int MaxCode = 20;
    public const int MaxVersion = 50;

    private SourceReference(SourceCitation value) : base(value)
    {
    }

    public static SourceReference Create(string code, string? version) => new(new SourceCitation(code, version));

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new SourceReferenceValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}
