namespace Mdm.Domain.Parties;

/// <summary>Códigos de error de los lugares y las zonas de llenado (F-01 a F-15 de API-MDM-002). Son contrato: se añaden, no se renombran.</summary>
public static class PartyFillingSiteErrors
{
    /// <summary>Forma de la entrada (400).</summary>
    public static class Validation
    {
        /// <summary>Un eje sin el otro.</summary>
        public const string LocationIncomplete = "validation.location_incomplete";

        /// <summary>Un eje o el radio fuera de rango, o un eje con más de seis decimales.</summary>
        public const string LocationInvalid = "validation.location_invalid";
        public const string CapacityOutOfRange = "validation.capacity_out_of_range";
        public const string AccessReferenceTooLong = "validation.access_reference_too_long";
        public const string ScheduleNotesTooLong = "validation.schedule_notes_too_long";
        public const string DangerousGoodsCodesInvalid = "validation.accepted_dangerous_goods_codes_invalid";
    }

    // 422
    public const string KindNotSupported = "filling_site.kind_not_supported";
    public const string DangerousGoodsNotAccepted = "filling_site.dangerous_goods_not_accepted";
    public const string DangerousGoodsUnknown = "filling_site.dangerous_goods_unknown";
    public const string LocationNotFound = "filling_site.location_not_found";
    public const string LocationNotUsable = "filling_site.location_not_usable";
    public const string CapacityExceedsSite = "filling_zone.capacity_exceeds_site";

    // 409
    public const string EstablishmentClosed = "filling_site.establishment_closed";
    public const string CodeNotUnique = "filling_site.code_not_unique";
    public const string Closed = "filling_site.closed";
    public const string AlreadyActive = "filling_site.already_active";
    public const string AlreadyInactive = "filling_site.already_inactive";
    public const string ZoneCodeNotUnique = "filling_zone.code_not_unique";
    public const string ZoneAlreadyActive = "filling_zone.already_active";
    public const string ZoneAlreadyInactive = "filling_zone.already_inactive";
}
