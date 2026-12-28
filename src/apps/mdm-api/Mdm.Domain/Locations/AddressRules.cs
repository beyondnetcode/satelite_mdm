namespace Mdm.Domain.Locations;

using Mdm.Domain.Geography;

/// <summary>Reglas de una dirección, sea de una ubicación o de una sede (API-MDM-002 §5.5). Ninguna nombra un país: las decide su escalera y su formato.</summary>
internal static class AddressRules
{
    /// <summary>Un país o un lugar desactivados después no impiden corregir el resto de la dirección, si ninguno de los dos cambia.</summary>
    public static string? Check(PostalAddress address, PostalAddress? current, AddressContext context)
    {
        var unchanged = current is not null && current.CountryCode == address.CountryCode && current.GeoPlaceId == address.GeoPlaceId;
        if (!unchanged && !context.Countries.Contains(address.CountryCode))
        {
            return AddressErrors.CountryUnknown;
        }

        var facts = context.Facts;
        var error = address.GeoPlaceId is null
            ? CheckWithoutPlace(current, facts)
            : CheckWithPlace(address, unchanged, facts);
        return error ?? CheckRequired(address, facts.Format);
    }

    /// <summary>Solo el territorio, sin dirección: el lugar, si lo hay, existe, está activo y es del país. Vale cualquier nivel.</summary>
    public static string? CheckTerritory((string CountryCode, Guid? PlaceId) territory, (string CountryCode, Guid? PlaceId)? current, AddressContext context)
    {
        if (territory == current)
        {
            return null;
        }

        if (!context.Countries.Contains(territory.CountryCode))
        {
            return AddressErrors.CountryUnknown;
        }

        return territory.PlaceId is null ? null : CheckExisting(territory.CountryCode, context.Facts.Place);
    }

    private static string? CheckWithPlace(PostalAddress address, bool unchanged, AddressFacts facts)
    {
        var error = unchanged ? null : CheckPlace(address, facts.Place);
        return error is null && facts.TextsContradictPlace ? AddressErrors.TextMismatch : error;
    }

    private static string? CheckPlace(PostalAddress address, AddressPlace? place) =>
        CheckExisting(address.CountryCode, place) ?? (place!.IsAddressLevel ? null : AddressErrors.PlaceNotAddressLevel);

    private static string? CheckExisting(string countryCode, AddressPlace? place)
    {
        if (place is null)
        {
            return AddressErrors.PlaceNotFound;
        }

        if (!place.IsActive)
        {
            return AddressErrors.PlaceNotActive;
        }

        return place.CountryCode == countryCode ? null : AddressErrors.PlaceCountryMismatch;
    }

    /// <summary>Con escalera, el lugar es obligatorio, salvo si ya estaba sin él; sin escalera, valen los dos textos libres.</summary>
    private static string? CheckWithoutPlace(PostalAddress? current, AddressFacts facts)
    {
        var hadNone = current is { GeoPlaceId: null };
        return facts.HasLadder && (!hadNone || facts.UnplacedTextError is not null) ? AddressErrors.PlaceRequired : facts.UnplacedTextError;
    }

    private static string? CheckRequired(PostalAddress address, AddressFormat format)
    {
        var placed = address.GeoPlaceId is not null;
        if (format.Requires(AddressField.Locality) && !placed && address.LocalityText is null)
        {
            return AddressErrors.Validation.LocalityRequired;
        }

        if (format.Requires(AddressField.AdministrativeArea) && !placed && address.AdministrativeAreaText is null)
        {
            return AddressErrors.Validation.AdministrativeAreaRequired;
        }

        return format.Requires(AddressField.PostalCode) && address.PostalCode is null ? AddressErrors.Validation.PostalCodeRequired : null;
    }
}

/// <summary>Países activos del maestro y lo que Geografía dice de la dirección.</summary>
internal readonly record struct AddressContext(IReadOnlySet<string> Countries, AddressFacts Facts);
