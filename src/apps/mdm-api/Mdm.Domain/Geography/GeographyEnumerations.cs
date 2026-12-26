namespace Mdm.Domain.Geography;

/// <summary>Tipo de lugar. El nombre es el literal del contrato. Los identificadores se persisten: se añaden, no se renumeran.</summary>
public sealed class PlaceType : DomainEnumeration
{
    public static readonly PlaceType Country = new(1, "Country");
    public static readonly PlaceType AdministrativeDivision = new(2, "AdministrativeDivision");
    public static readonly PlaceType Locality = new(3, "Locality");
    public static readonly PlaceType TradeLocation = new(4, "TradeLocation");

    private PlaceType(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Estado de un lugar: <c>Inactive</c> es reversible; <c>Historical</c>, solo por sucesión (ADR-MDM-002 D3).</summary>
public sealed class PlaceStatus : DomainEnumeration
{
    public static readonly PlaceStatus Active = new(1, "Active");
    public static readonly PlaceStatus Inactive = new(2, "Inactive");
    public static readonly PlaceStatus Historical = new(3, "Historical");

    private PlaceStatus(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Clase de nombre de un lugar.</summary>
public sealed class PlaceNameKind : DomainEnumeration
{
    public static readonly PlaceNameKind Official = new(1, "Official");
    public static readonly PlaceNameKind Alternative = new(2, "Alternative");
    public static readonly PlaceNameKind InternationalTrade = new(3, "InternationalTrade");
    public static readonly PlaceNameKind Transliterated = new(4, "Transliterated");
    public static readonly PlaceNameKind Short = new(5, "Short");
    public static readonly PlaceNameKind Historical = new(6, "Historical");

    private PlaceNameKind(int id, string name) : base(id, name)
    {
    }
}

/// <summary>Qué permite la licencia de una fuente. Sin evidencia de lo contrario, solo uso interno (D-048).</summary>
public sealed class Redistribution : DomainEnumeration
{
    public static readonly Redistribution InternalOnly = new(1, "InternalOnly");
    public static readonly Redistribution Redistributable = new(2, "Redistributable");
    public static readonly Redistribution RedistributableWithAttribution = new(3, "RedistributableWithAttribution");

    private Redistribution(int id, string name) : base(id, name)
    {
    }
}

/// <summary>De qué depende el comienzo de un código: de nada, del país o del código del lugar padre.</summary>
public sealed class CodePrefixRule : DomainEnumeration
{
    public static readonly CodePrefixRule None = new(0, "None");
    public static readonly CodePrefixRule CountryAlpha2 = new(1, "CountryAlpha2");
    public static readonly CodePrefixRule ParentValue = new(2, "ParentValue");

    private CodePrefixRule(int id, string name) : base(id, name)
    {
    }
}
