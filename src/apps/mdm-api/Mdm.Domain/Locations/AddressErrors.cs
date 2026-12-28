namespace Mdm.Domain.Locations;

/// <summary>Códigos de error de una dirección, la de una ubicación y la propia de una sede. Son contrato: se añaden, no se renombran.</summary>
public static class AddressErrors
{
    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string Line1Required = "validation.address_line1_required";
        public const string Line1TooLong = "validation.address_line1_too_long";
        public const string TextTooLong = "validation.address_text_too_long";
        public const string LocalityRequired = "validation.address_locality_required";
        public const string AdministrativeAreaRequired = "validation.address_administrative_area_required";
        public const string PostalCodeRequired = "validation.address_postal_code_required";
        public const string GeoPlaceIdInvalid = "validation.geo_place_id_invalid";
    }

    // 422
    public const string CountryUnknown = "address.country_unknown";
    public const string PlaceNotFound = "address.geo_place.not_found";
    public const string PlaceNotActive = "address.geo_place.not_active";
    public const string PlaceNotAddressLevel = "address.geo_place.not_address_level";
    public const string PlaceCountryMismatch = "address.geo_place.country_mismatch";
    public const string PlaceRequired = "address.geo_place.required";
    public const string TextMismatch = "address.geo_place.text_mismatch";
}
