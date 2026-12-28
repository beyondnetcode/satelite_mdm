namespace Mdm.Domain.Geography;

/// <summary>Parte de una dirección, sin nombre de ningún país. El nombre es el literal del contrato; los identificadores se persisten.</summary>
public sealed class AddressField : DomainEnumeration
{
    public static readonly AddressField Line1 = new(1, "line1");
    public static readonly AddressField Line2 = new(2, "line2");

    /// <summary>El lugar del nivel de dirección (distrito, comuna) o, sin escalera, la ciudad en texto.</summary>
    public static readonly AddressField Locality = new(3, "locality");

    /// <summary>Las divisiones que contienen a la localidad o, sin escalera, la región en texto.</summary>
    public static readonly AddressField AdministrativeArea = new(4, "administrativeArea");
    public static readonly AddressField PostalCode = new(5, "postalCode");

    private AddressField(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Una parte dentro del formato: en qué línea va, si se exige y cómo se llama en ese país.</summary>
public sealed record AddressFormatField(AddressField Field, int Line, string Label, bool IsRequired = false);

/// <summary>
/// Cómo se escribe una dirección de un país y qué se exige (ADR-MDM-002 D14). Es dato por país; quien no lo declara usa el genérico.
/// Las partes van en el orden en que se escriben.
/// </summary>
public sealed record AddressFormat(IReadOnlyList<AddressFormatField> Fields)
{
    public static readonly AddressFormat Generic = new(
    [
        new(AddressField.Line1, 1, "Dirección", IsRequired: true),
        new(AddressField.Line2, 2, "Complemento"),
        new(AddressField.Locality, 3, "Ciudad"),
        new(AddressField.AdministrativeArea, 4, "Región"),
        new(AddressField.PostalCode, 5, "Código postal"),
    ]);

    public IReadOnlyList<IReadOnlyList<AddressField>> Lines =>
        [.. Fields.GroupBy(f => f.Line).OrderBy(g => g.Key).Select(g => (IReadOnlyList<AddressField>)[.. g.Select(f => f.Field)])];

    public bool Requires(AddressField field) => Fields.Any(f => f.IsRequired && Equals(f.Field, field));

    /// <summary>La dirección como se escribe en el país; lo que falta no deja huecos.</summary>
    public IReadOnlyList<string> Write(IReadOnlyDictionary<AddressField, string?> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        return [.. Lines
            .Select(line => string.Join(' ', line.Select(values.GetValueOrDefault).Where(v => !string.IsNullOrWhiteSpace(v))))
            .Where(line => line.Length > 0)];
    }
}
