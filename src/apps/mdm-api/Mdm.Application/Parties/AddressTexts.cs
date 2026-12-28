namespace Mdm.Application.Parties;

using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Locations;
using Mdm.Application.Locations.DTOs;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>
/// Los textos de una dirección, calculados de su lugar. Es el único sitio que conoce los nombres peruanos del contrato, que siguen
/// publicándose hasta que nadie los lea (G-615); no se guardan.
/// </summary>
public static class AddressTexts
{
    private const string UbigeoScheme = "UBIGEO-INEI";

    /// <summary>La dirección como se publica. Sin lugar, los textos libres salen también con los nombres anteriores.</summary>
    public static AddressDto Publish(PostalAddress address, PlaceNodeDto? place, AddressFormat format)
    {
        ArgumentNullException.ThrowIfNull(address);
        ArgumentNullException.ThrowIfNull(format);
        var legacy = place is null ? new Legacy(null, address.AdministrativeAreaText, null, address.LocalityText) : LegacyOf(place);
        return new AddressDto(address.Line1, address.CountryCode)
        {
            Line2 = address.Line2,
            GeoPlaceId = address.GeoPlaceId,
            GeoPlace = AddressWriting.PlaceOf(place),
            LocalityText = address.LocalityText,
            AdministrativeAreaText = address.AdministrativeAreaText,
            Ubigeo = legacy.Ubigeo,
            Department = legacy.Department,
            Province = legacy.Province,
            District = legacy.District,
            PostalCode = address.PostalCode,
            Reference = address.Reference,
            FormattedLines = AddressWriting.LinesOf(address, place, format),
        };
    }

    internal static AddressFacts FactsOf(AddressInput input, AddressGeography geography)
    {
        var place = geography.Place;
        return new AddressFacts
        {
            HasLadder = geography.HasLadder,
            Format = geography.Format,
            Place = place is null ? null : new AddressPlace(place.CountryCode, place.Self.Status == PlaceStatus.Active.Name, geography.IsAddressLevel),
            TextsContradictPlace = place is not null && Contradicts(input, LegacyOf(place)),
            UnplacedTextError = input.GeoPlaceId is null ? UnplacedErrorOf(input) : null,
        };
    }

    private static bool Contradicts(AddressInput input, Legacy official) => new (string? Sent, string? Official)[]
    {
        (input.Ubigeo, official.Ubigeo),
        (input.Department, official.Department),
        (input.Province, official.Province),
        (input.District, official.District),
        (input.LocalityText, null),
        (input.AdministrativeAreaText, null),
    }.Any(t => DomainGuards.NormalizeOptionalText(t.Sent) is { } sent && sent != t.Official);

    /// <summary>El ubigeo y la provincia no tienen dónde guardarse sin lugar: se dice, en vez de perderlos.</summary>
    private static string? UnplacedErrorOf(AddressInput input)
    {
        if (!string.IsNullOrWhiteSpace(input.Ubigeo))
        {
            return PartyErrors.Validation.UbigeoRequiresPe;
        }

        return string.IsNullOrWhiteSpace(input.Province) ? null : PartyErrors.Validation.ProvinceRequiresPlace;
    }

    private static Legacy LegacyOf(PlaceNodeDto place)
    {
        var names = place.Ancestors.Append(place.Self).Where(p => p.Level >= 1).ToDictionary(p => p.Level!.Value, p => p.OfficialName);
        return new Legacy(
            place.Self.CanonicalCode is { SchemeCode: UbigeoScheme } code ? code.Value : null,
            names.GetValueOrDefault(1),
            names.GetValueOrDefault(2),
            names.GetValueOrDefault(3));
    }

    private sealed record Legacy(string? Ubigeo, string? Department, string? Province, string? District);
}
