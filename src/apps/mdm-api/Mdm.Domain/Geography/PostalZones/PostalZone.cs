using System.Text.RegularExpressions;
using Mdm.Domain.Kernel;

namespace Mdm.Domain.Geography.PostalZones;

/// <summary>Códigos de error de las zonas postales (API-MDM-003 §6.1).</summary>
public static class PostalZoneErrors
{
    public const string NotFound = "geo.postal_zone.not_found";
    public const string CodeDuplicate = "geo.postal_zone.code_duplicate";
    public const string AlreadyExpired = "geo.postal_zone.already_expired";
    public const string NotUsedByCountry = "geo.postal_zone.not_used_by_country";
    public const string InvalidFormat = "geo.postal_zone.invalid_format";
    public const string PlaceCountryMismatch = "geo.postal_zone.place_country_mismatch";
    public const string PlaceUnknown = "geo.postal_zone.place_unknown";

    // De forma (400).
    public const string CodeInvalid = "validation.postal_code_invalid";
    public const string PlacesInvalid = "validation.place_ids_invalid";
    public const string ValidToInvalid = "validation.valid_to_invalid";
    public const string CurrentOnlyInvalid = "validation.current_only_invalid";
}

/// <summary>Lo que el país dice de sus códigos postales.</summary>
public sealed record PostalPolicy(bool UsesPostalCode, string? Pattern);

/// <summary>Un lugar que se quiere poner en la zona.</summary>
public sealed record PostalPlace(Guid Id, string CountryCode, PlaceStatus Status);

/// <summary>Lo guardado de una zona.</summary>
public sealed record PostalZoneState(Guid Id, string CountryCode, string Code, long Version)
{
    public DateOnly ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public required string SourceCode { get; init; }

    public string? SourceVersion { get; init; }

    public IReadOnlyList<Guid> PlaceIds { get; init; } = [];
}

/// <summary>Un código postal de un país y los lugares que cubre. Un lugar puede estar en varias zonas y una zona cubrir varios lugares.</summary>
public sealed class PostalZone
{
    public const int MaxCode = 20;
    public const int MaxPlaces = 500;

    private PostalZone(PostalZoneState state, long persistedVersion)
    {
        State = state;
        PersistedVersion = persistedVersion;
    }

    public PostalZoneState State { get; private set; }

    /// <summary>La versión con la que se leyó; cero si es nueva.</summary>
    public long PersistedVersion { get; }

    public static PostalZone Load(PostalZoneState state)
    {
        ArgumentNullException.ThrowIfNull(state);
        return new PostalZone(state, state.Version);
    }

    /// <summary>En mayúsculas y sin espacios en los extremos: algunos países llevan uno dentro.</summary>
    public static string? NormalizeCode(string? code) =>
        string.IsNullOrWhiteSpace(code) || code.Trim().Length > MaxCode ? null : code.Trim().ToUpperInvariant();

    /// <summary>¿Hasta 500 y ninguno repetido?</summary>
    public static bool AreValid(IReadOnlyList<Guid>? placeIds) => placeIds is { Count: <= MaxPlaces } && placeIds.Distinct().Count() == placeIds.Count;

    public static Result<PostalZone> Register(PostalZoneState draft, PostalPolicy? policy, IReadOnlyList<PostalPlace> places)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ArgumentNullException.ThrowIfNull(places);
        var error = CheckCode(draft.Code, policy) ?? CheckPlaces(draft.PlaceIds, draft.CountryCode, places);
        return error is null ? Result<PostalZone>.Success(new PostalZone(draft with { Version = 1 }, 0)) : Result<PostalZone>.Failure(error);
    }

    /// <summary>Cambia los lugares. Uno que ya estaba y dejó de existir puede quedarse; no se añade otro que ya no existe.</summary>
    public Result ReplacePlaces(IReadOnlyList<Guid> placeIds, IReadOnlyList<PostalPlace> places)
    {
        ArgumentNullException.ThrowIfNull(placeIds);
        ArgumentNullException.ThrowIfNull(places);
        var error = State.ValidTo is not null ? PostalZoneErrors.AlreadyExpired : CheckPlaces([.. placeIds.Except(State.PlaceIds)], State.CountryCode, places);
        if (error is not null)
        {
            return Result.Failure(error);
        }

        Change(State with { PlaceIds = placeIds });
        return Result.Success();
    }

    public Result Expire(DateOnly validTo)
    {
        if (State.ValidTo is not null || validTo < State.ValidFrom)
        {
            return Result.Failure(State.ValidTo is not null ? PostalZoneErrors.AlreadyExpired : PostalZoneErrors.ValidToInvalid);
        }

        Change(State with { ValidTo = validTo });
        return Result.Success();
    }

    private static string? CheckCode(string code, PostalPolicy? policy)
    {
        if (policy is not { UsesPostalCode: true })
        {
            return PostalZoneErrors.NotUsedByCountry;
        }

        return policy.Pattern is { } pattern && !Regex.IsMatch(code, pattern, RegexOptions.NonBacktracking | RegexOptions.CultureInvariant)
            ? PostalZoneErrors.InvalidFormat
            : null;
    }

    private static string? CheckPlaces(IReadOnlyList<Guid> ids, string countryCode, IReadOnlyList<PostalPlace> places)
    {
        var added = places.Where(p => ids.Contains(p.Id)).ToList();
        if (added.Count != ids.Count)
        {
            return PostalZoneErrors.PlaceUnknown;
        }

        if (added.Exists(p => p.CountryCode != countryCode))
        {
            return PostalZoneErrors.PlaceCountryMismatch;
        }

        return added.Exists(p => p.Status == PlaceStatus.Historical) ? DomainErrors.Geography.PlaceHistorical : null;
    }

    private void Change(PostalZoneState next) => State = next with { Version = State.Version + 1 };
}
