namespace Mdm.Domain.Locations;

/// <summary>Códigos de error de la ubicación (API-MDM-007). Son contrato: se publican tal cual en <c>code</c>; se añaden, no se renombran.</summary>
public static class LocationErrors
{
    /// <summary>La ubicación, o el identificador suyo que nombra la ruta, no existe en el tenant.</summary>
    public const string NotFound = "location.not_found";

    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        public const string TypeCodeRequired = "validation.location_type_code_required";
        public const string TypeCodeTooLong = "validation.location_type_code_too_long";
        public const string PositionRequired = "validation.location_position_required";
        public const string LatitudeInvalid = "validation.latitude_invalid";
        public const string LongitudeInvalid = "validation.longitude_invalid";
        public const string ElevationInvalid = "validation.elevation_invalid";
        public const string PrecisionInvalid = "validation.point_precision_invalid";
        public const string PointSourceInvalid = "validation.point_source_invalid";
        public const string PointSourceCodeRequired = "validation.point_source_code_required";
        public const string PointSourceCodeNotAllowed = "validation.point_source_code_not_allowed";
        public const string CapturedAtInvalid = "validation.point_captured_at_invalid";
        public const string ParentIdInvalid = "validation.parent_location_id_invalid";
        public const string SchemeInvalid = "validation.location_scheme_invalid";
        public const string ExternalSystemIdInvalid = "validation.external_system_id_invalid";
        public const string ExternalSystemRequired = "validation.external_system_required";
        public const string ExternalSystemNotAllowed = "validation.external_system_not_allowed";
        public const string GlnInvalid = "validation.gln_invalid";
        public const string IdentifierFilterIncomplete = "validation.location_identifier_filter_incomplete";
        public const string DuplicateFilterRequired = "validation.duplicate_filter_required";
    }

    // 422
    public const string TypeUnknown = "location.type_unknown";
    public const string ParentNotFound = "location.parent_not_found";
    public const string ParentCycle = "location.parent_cycle";
    public const string CountryImmutable = "location.country_immutable";
    public const string AddressImmutable = "location.address_cannot_be_removed";


    /// <summary>La fuente del punto no existe o su licencia no permite conservarlo.</summary>
    public const string PointSourceNotStorable = "location.point_source_not_storable";

    // 409
    public const string CodeNotUnique = "location.code_not_unique";
    public const string AlreadyActive = "location.already_active";
    public const string AlreadyInactive = "location.already_inactive";
    public const string IdentifierDuplicate = "location.identifier.duplicate";
    public const string IdentifierAlreadyEnded = "location.identifier.already_ended";
}

/// <summary>La geocodificación es un servicio externo (ADR-MDM-004): sin ella el punto se escribe a mano.</summary>
public static class GeocodingErrors
{
    /// <summary>No hay proveedor configurado, o su licencia no permite conservar lo que responde.</summary>
    public const string NotConfigured = "geocoding.not_configured";

    /// <summary>El proveedor no respondió a tiempo o respondió con un error.</summary>
    public const string Unavailable = "geocoding.unavailable";
}
