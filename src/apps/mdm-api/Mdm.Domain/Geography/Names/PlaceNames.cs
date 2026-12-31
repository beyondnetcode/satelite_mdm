using System.Text.RegularExpressions;
using Mdm.Domain.Kernel;

namespace Mdm.Domain.Geography.Names;

/// <summary>Códigos de error de los nombres de un lugar (API-MDM-003 §6.1).</summary>
public static class PlaceNameErrors
{
    public const string Duplicate = "geo.name.duplicate";
    public const string AlreadyExpired = "geo.name.already_expired";
    public const string OfficialNotExpirable = "geo.name.official_not_expirable";

    /// <summary>El lugar no tiene ese nombre.</summary>
    public const string NotFound = "geo.name.not_found";

    /// <summary>El lugar no tiene un nombre oficial en ese idioma: PL-05 corrige uno que existe.</summary>
    public const string OfficialNotInLanguage = "geo.name.official_not_in_language";

    /// <summary>El nombre de un país o de un puerto no se cambia aquí.</summary>
    public const string PlaceTypeNotSupported = "geo.place.type_not_supported";

    // De forma (400).
    public const string NameInvalid = "validation.place_name_invalid";
    public const string LanguageInvalid = "validation.language_code_invalid";
    public const string KindInvalid = "validation.name_kind_invalid";
    public const string ValidToInvalid = "validation.valid_to_invalid";
}

/// <summary>Un nombre guardado. Una fecha nula es que la fuente no la dice o que sigue vigente.</summary>
public sealed record PlaceNameEntry(Guid Id, string Name, string LanguageCode, PlaceNameKind Kind)
{
    public bool IsPreferred { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public required string SourceCode { get; init; }

    public string? SourceVersion { get; init; }

    public bool IsOpen => ValidTo is null;
}

/// <summary>El lugar visto desde sus nombres.</summary>
public sealed record PlaceNamesState(Guid PlaceId, PlaceType Type, PlaceStatus Status, long Version)
{
    public required string OfficialName { get; init; }

    public IReadOnlyList<PlaceNameEntry> Names { get; init; } = [];
}

/// <summary>
/// Los nombres de un lugar: el oficial se corrige y los demás se añaden y se vencen. Ninguno se borra. Un nombre que cambia por ley no pasa
/// por aquí, sino por una sucesión.
/// </summary>
public sealed partial class PlaceNames : AggregateRoot<PlaceNames, PlaceNamesProps>
{
    public const int MaxLength = 200;

    /// <summary>La fuente de lo que escribe una persona en MDM: no lo publicó ninguna autoridad.</summary>
    public const string OwnSource = "ORG";

    private static readonly PlaceNameKind[] Addable =
        [PlaceNameKind.Alternative, PlaceNameKind.InternationalTrade, PlaceNameKind.Transliterated, PlaceNameKind.Short];

    private PlaceNames(PlaceNamesState state)
        : base(PlaceNamesProps.From(state))
    {
        SetId(state.PlaceId.ToString());
        Version = state.Version;
        PersistedVersion = state.Version;
    }

    /// <summary>Lo que se guarda.</summary>
    public PlaceNamesState State => new(Props.PlaceId, Props.Type, Props.Status, Version) { OfficialName = Props.OfficialName, Names = Props.Names };

    /// <summary>Oculta la de la shell, que es <c>int</c>: la columna es <c>bigint</c>. Es su <c>ETag</c>.</summary>
    public new long Version { get; private set; }

    /// <summary>La versión con la que se leyó: la que debe seguir en la base al guardar.</summary>
    public long PersistedVersion { get; }

    public static PlaceNames Load(PlaceNamesState state)
    {
        ArgumentNullException.ThrowIfNull(state);
        return new PlaceNames(state);
    }

    public static string? CheckName(string? name) =>
        string.IsNullOrWhiteSpace(name) || name.Trim().Length > MaxLength || GeographyText.NormalizeName(name).Length == 0 ? PlaceNameErrors.NameInvalid : null;

    public static string? CheckLanguage(string? code) => code is not null && Language().IsMatch(code) ? null : PlaceNameErrors.LanguageInvalid;

    /// <summary>Las clases que una persona puede añadir.</summary>
    public static PlaceNameKind? AddableKind(string? name) => Array.Find(Addable, k => k.Name == name);

    /// <summary>
    /// Corrige el nombre oficial. El anterior queda como histórico hasta el día antes; si empezó a regir hoy mismo, se corrige sin dejar rastro.
    /// Repetir el que ya tiene no cambia nada.
    /// </summary>
    public Result Correct(string languageCode, string name, DateOnly today)
    {
        ArgumentNullException.ThrowIfNull(name);
        if ((CheckLanguage(languageCode) ?? CheckName(name) ?? CheckWritable(PlaceType.AdministrativeDivision, PlaceType.Locality)) is { } error)
        {
            return Result.Failure(error);
        }

        var text = name.Trim();
        var open = FindOfficial(n => n.LanguageCode == languageCode);
        if (open is null)
        {
            return Result.Failure(PlaceNameErrors.OfficialNotInLanguage);
        }

        if (open.Name == text)
        {
            return Result.Success();
        }

        var isMain = open.Name == Props.OfficialName;
        Change(Props with
        {
            OfficialName = isMain ? text : Props.OfficialName,
            Names = [.. Props.Names.Where(n => n.Id != open.Id), .. Succeed(open, text, today)],
        });
        return Result.Success();
    }

    /// <summary>El nombre que da la ley desde <paramref name="from"/>: sustituye al principal, en su idioma.</summary>
    public Result Rename(string name, DateOnly from)
    {
        ArgumentNullException.ThrowIfNull(name);
        if ((CheckName(name) ?? CheckWritable()) is { } error)
        {
            return Result.Failure(error);
        }

        var open = FindOfficial(n => n.Name == Props.OfficialName);
        if (open is null)
        {
            return Result.Failure(PlaceNameErrors.OfficialNotInLanguage);
        }

        Change(Props with { OfficialName = name, Names = [.. Props.Names.Where(n => n.Id != open.Id), .. Succeed(open, name, from)] });
        return Result.Success();
    }

    public Result Add(PlaceNameEntry entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        if ((AdditionalName.Create(entry).FirstErrorCode() ?? CheckWritable()) is { } error)
        {
            return Result.Failure(error);
        }

        if (HasOpen(entry))
        {
            return Result.Failure(PlaceNameErrors.Duplicate);
        }

        // Un solo preferido por idioma entre los que no son el oficial.
        var others = entry.IsPreferred
            ? Props.Names.Select(n => n.IsPreferred && n.Kind != PlaceNameKind.Official && n.LanguageCode == entry.LanguageCode ? n with { IsPreferred = false } : n)
            : Props.Names;
        Change(Props with { Names = [.. others, entry] });
        return Result.Success();
    }

    public Result Expire(Guid nameId, DateOnly validTo)
    {
        if (CheckWritable() is { } error)
        {
            return Result.Failure(error);
        }

        var entry = Props.Names.FirstOrDefault(n => n.Id == nameId);
        if (CheckExpirable(entry, validTo) is { } reason)
        {
            return Result.Failure(reason);
        }

        Change(Props with { Names = [.. Props.Names.Select(n => n.Id == nameId ? n with { ValidTo = validTo } : n)] });
        return Result.Success();
    }

    /// <summary>El nombre que rige desde <paramref name="from"/> y, si el anterior llegó a regir, ese como histórico.</summary>
    private static List<PlaceNameEntry> Succeed(PlaceNameEntry open, string name, DateOnly from)
    {
        if (open.ValidFrom is { } started && started >= from)
        {
            return [open with { Name = name, SourceCode = OwnSource, SourceVersion = null }];
        }

        return
        [
            open with { Kind = PlaceNameKind.Historical, IsPreferred = false, ValidTo = from.AddDays(-1) },
            new PlaceNameEntry(Guid.NewGuid(), name, open.LanguageCode, PlaceNameKind.Official) { IsPreferred = true, ValidFrom = from, SourceCode = OwnSource },
        ];
    }

    private static string? CheckExpirable(PlaceNameEntry? entry, DateOnly validTo)
    {
        if (entry is null)
        {
            return PlaceNameErrors.NotFound;
        }

        if (entry.Kind == PlaceNameKind.Official)
        {
            return PlaceNameErrors.OfficialNotExpirable;
        }

        if (!entry.IsOpen)
        {
            return PlaceNameErrors.AlreadyExpired;
        }

        return validTo < entry.ValidFrom ? PlaceNameErrors.ValidToInvalid : null;
    }

    /// <summary>El nombre oficial vigente que cumple la condición.</summary>
    private PlaceNameEntry? FindOfficial(Func<PlaceNameEntry, bool> condition) =>
        Props.Names.FirstOrDefault(n => n.IsOpen && n.Kind == PlaceNameKind.Official && condition(n));

    /// <summary>¿Hay ya uno vigente igual, sin mirar tildes ni mayúsculas, de su clase y en su idioma?</summary>
    private bool HasOpen(PlaceNameEntry entry)
    {
        var normalized = GeographyText.NormalizeName(entry.Name);
        return Props.Names.Any(n => n.IsOpen && n.Kind == entry.Kind && n.LanguageCode == entry.LanguageCode && GeographyText.NormalizeName(n.Name) == normalized);
    }

    private string? CheckWritable(params PlaceType[] types)
    {
        if (types.Length > 0 && !types.Contains(Props.Type))
        {
            return PlaceNameErrors.PlaceTypeNotSupported;
        }

        return Props.Status == PlaceStatus.Historical ? DomainErrors.Geography.PlaceHistorical : null;
    }

    private void Change(PlaceNamesProps next)
    {
        SetProps(next);
        Version++;
        TrackingState.MarkAsDirty();
    }

    [GeneratedRegex("^[a-z]{2,3}(-[A-Z]{2})?\\z", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    private static partial Regex Language();
}
