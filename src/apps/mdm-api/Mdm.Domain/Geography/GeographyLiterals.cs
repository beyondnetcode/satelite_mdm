namespace Mdm.Domain.Geography;

/// <summary>Los literales del contrato leídos como enumeraciones del dominio.</summary>
public static class GeographyLiterals
{
    /// <summary>El valor con ese nombre exacto, o nulo.</summary>
    public static T? Find<T>(string? name)
        where T : DomainEnumeration =>
        DomainEnumeration.GetAll<T>().FirstOrDefault(e => string.Equals(e.Name, name, StringComparison.Ordinal));
}
