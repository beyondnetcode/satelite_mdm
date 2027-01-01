using Mdm.Domain.Geography.Successions;

namespace Mdm.Domain.Geography.Places;

/// <summary>Lo que dice quien registra un país, una división o una localidad.</summary>
public sealed record NewPlace(string OfficialName, string LanguageCode)
{
    /// <summary>Nulo si no se sabe desde cuándo existe.</summary>
    public DateOnly? ValidFrom { get; init; }

    public required SourceCitation Source { get; init; }
}

/// <summary>Una división con el código de su nivel.</summary>
public sealed record NewDivision(NewPlace Place, SuccessionCode Code);

/// <summary>Un país con sus tres códigos ISO 3166-1, ya en mayúsculas.</summary>
public sealed record NewCountry(string Alpha2, string Alpha3, string Numeric, NewPlace Place)
{
    /// <summary>El idioma de su nombre oficial en MDM, como en la carga inicial.</summary>
    public const string Language = "es";

    public string? EnglishName { get; init; }

    /// <summary>Por esquema. El primero es el principal.</summary>
    internal (string Scheme, string Value)[] Codes => [(CountryCodes.Alpha2, Alpha2), (CountryCodes.Alpha3, Alpha3), (CountryCodes.Numeric, Numeric)];
}

/// <summary>Los esquemas ISO 3166-1 de un país.</summary>
public static class CountryCodes
{
    public const string Alpha2 = "ISO-3166-1-A2";
    public const string Alpha3 = "ISO-3166-1-A3";
    public const string Numeric = "ISO-3166-1-N";
}

/// <summary>Un código que se añade a un lugar que ya existe.</summary>
public sealed record NewPlaceCode(Guid Id, SuccessionCode Code)
{
    public DateOnly? ValidFrom { get; init; }

    public required SourceCitation Source { get; init; }
}

/// <summary>Un esquema del catálogo: a qué lugares da códigos y con qué forma.</summary>
public sealed record PlaceScheme(string Code, string ValuePattern, CodePrefixRule PrefixRule)
{
    /// <summary>Nulo si es de todos los países.</summary>
    public Guid? CountryId { get; init; }

    public IReadOnlyList<PlaceType> AppliesTo { get; init; } = [];
}

/// <summary>Lo que el catálogo dice de un código nuevo.</summary>
public sealed record NewCodeFacts(PlaceScheme? Scheme)
{
    /// <summary>El código vigente, en ese esquema, del lugar que lo contiene.</summary>
    public string? ParentValue { get; init; }

    /// <summary>Es o fue de algún lugar.</summary>
    public bool IsTaken { get; init; }
}

/// <summary>El nivel en que entraría una división: el siguiente al de su padre.</summary>
public sealed record LevelFacts(bool HasLadder)
{
    /// <summary>El esquema principal de ese nivel; nulo si la escalera termina antes.</summary>
    public string? SchemeCode { get; init; }

    /// <summary>El largo de los códigos que ya hay en ese nivel; nulo si aún no hay ninguno.</summary>
    public int? CodeLength { get; init; }
}

/// <summary>Los lugares que ya cuelgan de donde irá una localidad.</summary>
public sealed record SiblingFacts(bool HasSameName, IReadOnlyCollection<string> Segments);

/// <summary>De qué depende poder mover un lugar.</summary>
public sealed record MoveFacts(bool HasDescendants, bool IsInOpenSuccession)
{
    /// <summary>El código del padre nuevo en cada esquema cuyos códigos empiezan por el de su padre.</summary>
    public IReadOnlyDictionary<string, string> Prefixes { get; init; } = new Dictionary<string, string>();
}
