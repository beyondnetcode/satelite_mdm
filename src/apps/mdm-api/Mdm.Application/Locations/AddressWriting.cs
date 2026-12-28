namespace Mdm.Application.Locations;

using Mdm.Application.Geography.DTOs;
using Mdm.Application.Locations.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Locations;

/// <summary>Una dirección escrita como en su país: los nombres del territorio salen de su lugar o, sin él, de los textos libres.</summary>
public static class AddressWriting
{
    public static IReadOnlyList<string> LinesOf(PostalAddress address, PlaceNodeDto? place, AddressFormat format)
    {
        ArgumentNullException.ThrowIfNull(address);
        ArgumentNullException.ThrowIfNull(format);
        return format.Write(new Dictionary<AddressField, string?>
        {
            [AddressField.Line1] = address.Line1,
            [AddressField.Line2] = address.Line2,
            [AddressField.Locality] = place?.Self.OfficialName ?? address.LocalityText,
            [AddressField.AdministrativeArea] = place is null ? address.AdministrativeAreaText : AreasOf(place),
            [AddressField.PostalCode] = address.PostalCode,
        });
    }

    public static AddressPlaceDto? PlaceOf(PlaceNodeDto? place) =>
        place?.Self.CanonicalCode is { } code ? new AddressPlaceDto(place.Self.Id, place.Self.OfficialName, code) : null;

    /// <summary>«Lima, Lima» en el Perú; «Santiago, Metropolitana de Santiago» en Chile.</summary>
    private static string AreasOf(PlaceNodeDto place) => string.Join(", ", place.Ancestors.Where(p => p.Level >= 1).Reverse().Select(p => p.OfficialName));
}
