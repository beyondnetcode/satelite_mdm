using System.Text.RegularExpressions;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;

namespace Mdm.Domain.Geography.Places;

/// <summary>Reglas de dónde cuelga un lugar y de qué código lleva. Ninguna nombra un país ni un nivel.</summary>
internal static class PlaceRules
{
    /// <summary>El de un puerto o una localidad es el país o una división.</summary>
    public static string? CheckParent(PlaceParent? parent)
    {
        if (parent is null)
        {
            return SuccessionErrors.ParentNotFound;
        }

        return parent.Type == PlaceType.Country || parent.Type == PlaceType.AdministrativeDivision ? null : SuccessionErrors.ParentLevelInvalid;
    }

    /// <summary>Lo que choca con el estado del lugar del que va a colgar.</summary>
    public static string? CheckParentState(PlaceParent parent)
    {
        if (parent.Status != PlaceStatus.Active)
        {
            return parent.Status == PlaceStatus.Historical ? DomainErrors.Geography.PlaceHistorical : SuccessionErrors.ParentInactive;
        }

        return parent.IsEnding ? SuccessionErrors.PendingReview : null;
    }

    /// <summary>La división entra en el nivel siguiente al de su padre y lleva el código de ese nivel.</summary>
    public static string? CheckLevel(SuccessionCode code, LevelFacts level, NewCodeFacts facts)
    {
        if (!level.HasLadder)
        {
            return PlaceErrors.LadderMissing;
        }

        if (level.SchemeCode is null || level.SchemeCode != code.SchemeCode)
        {
            return SuccessionErrors.ParentLevelInvalid;
        }

        return facts.Scheme is null ? SuccessionErrors.SchemeUnknown : null;
    }

    /// <summary>La forma del código y por dónde empieza.</summary>
    public static string? CheckCode(SuccessionCode code, NewCodeFacts facts, string countryCode)
    {
        var scheme = facts.Scheme!;
        if (!Regex.IsMatch(code.Value, scheme.ValuePattern, RegexOptions.NonBacktracking | RegexOptions.CultureInvariant))
        {
            return SuccessionErrors.CodeInvalidFormat;
        }

        if (scheme.PrefixRule == CodePrefixRule.CountryAlpha2 && !code.Value.StartsWith(countryCode, StringComparison.Ordinal))
        {
            return PlaceErrors.CountryMismatch;
        }

        return scheme.PrefixRule == CodePrefixRule.ParentValue && !StartsWith(code.Value, facts.ParentValue) ? SuccessionErrors.CodeHierarchyMismatch : null;
    }

    public static string? CheckApplies(PlaceScheme? scheme, GeoPlaceState place)
    {
        if (scheme is null)
        {
            return SuccessionErrors.SchemeUnknown;
        }

        return scheme.AppliesTo.Contains(place.Type) && (scheme.CountryId is null || scheme.CountryId == place.CountryId) ? null : PlaceErrors.SchemeNotApplicable;
    }

    /// <summary>Lo que el padre nuevo no admite: un ciclo, otro país, otro nivel, el mismo que ya tiene o un código que no empieza por el suyo.</summary>
    public static string? CheckMove(GeoPlaceState place, PlaceParent? parent, MoveFacts facts)
    {
        if (parent is null)
        {
            return SuccessionErrors.ParentNotFound;
        }

        if (parent.Id == place.Id || parent.Path.StartsWith(place.Path + "/", StringComparison.Ordinal))
        {
            return PlaceErrors.Cycle;
        }

        if (place.Level is null || parent.CountryId != place.CountryId || parent.Level != place.Level - 1 || parent.Id == place.ParentId)
        {
            return SuccessionErrors.ParentLevelInvalid;
        }

        return place.Codes.All(c => !c.IsOpen || StartsWith(c.Value, facts.Prefixes.GetValueOrDefault(c.SchemeCode))) ? null : SuccessionErrors.CodeHierarchyMismatch;
    }

    /// <summary>El país no tiene código en el esquema de sus divisiones: entonces no hay nada que comparar.</summary>
    private static bool StartsWith(string value, string? parentValue) => parentValue is null || value.StartsWith(parentValue, StringComparison.Ordinal);
}
