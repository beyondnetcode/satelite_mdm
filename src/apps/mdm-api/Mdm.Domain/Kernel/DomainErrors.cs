namespace Mdm.Domain.Kernel;

/// <summary>
/// Catálogo de códigos de error de dominio. Son contrato: la presentación los publica en el campo
/// <c>code</c> del Problem Details y los clientes ramifican por ellos. Se añaden; no se renombran.
/// </summary>
public static class DomainErrors
{
    /// <summary>Reglas de forma de los objetos de valor.</summary>
    public static class Validation
    {
        public const string CodeRequired = "validation.code_required";
        public const string CodeTooLong = "validation.code_too_long";
        public const string NameRequired = "validation.name_required";
        public const string NameTooLong = "validation.name_too_long";
        public const string ActorRequired = "validation.actor_required";
        public const string ActorTooLong = "validation.actor_too_long";
        public const string IdRequired = "validation.id_required";
        public const string ReasonTooLong = "validation.reason_too_long";
        public const string ReasonRequired = "validation.reason_required";
        public const string SourceCodeInvalid = "validation.source_code_invalid";
        public const string SourceVersionInvalid = "validation.source_version_invalid";
        public const string ValidToBeforeValidFrom = "validation.valid_to_before_valid_from";

        // Configuración regional del país (D-070, RS-03 de API-MDM-006).
        public const string CurrenciesRequired = "validation.currencies_required";

        /// <summary>Moneda que no es de ISO 4217, no está activa en el catálogo o se repite.</summary>
        public const string UnknownCurrency = "validation.unknown_currency";
        public const string TimeZonesRequired = "validation.time_zones_required";

        /// <summary>Zona que no está en la base IANA o se repite.</summary>
        public const string UnknownTimeZone = "validation.unknown_time_zone";
        public const string UnknownLocale = "validation.unknown_locale";
        public const string MeasurementSystemInvalid = "validation.measurement_system_invalid";
        public const string WeekStartInvalid = "validation.week_start_invalid";
        public const string ClockCycleInvalid = "validation.clock_cycle_invalid";
    }

    /// <summary>Reglas del contexto de geografía.</summary>
    public static class Geography
    {
        /// <summary>MDM no tiene un país con ese código ISO 3166-1 alfa-2.</summary>
        public const string CountryNotFound = "geo.country.not_found";

        /// <summary>El país existe, pero nadie declaró su escalera de niveles.</summary>
        public const string SchemaNotDeclared = "geo.country.schema_not_declared";

        /// <summary>No hay un lugar con ese identificador o con ese código.</summary>
        public const string PlaceNotFound = "geo.place.not_found";

        /// <summary>El código, sin esquema, es de más de un lugar.</summary>
        public const string CodeAmbiguous = "geo.code.ambiguous";

        /// <summary>El lugar existe, pero no es un puerto ni otro lugar de comercio.</summary>
        public const string NotTradeLocation = "geo.trade_location.not_trade_location";

        /// <summary>Un lugar que dejó de existir por ley ya no cambia.</summary>
        public const string PlaceHistorical = "geo.place.historical";
    }

    /// <summary>Reglas de la configuración regional por país (D-070).</summary>
    public static class Regional
    {
        /// <summary>ISO 3166-1 no asigna ese código a ningún país.</summary>
        public const string CountryUnknown = "regional.country_unknown";

        /// <summary>Nadie declaró la configuración regional de ese país.</summary>
        public const string SettingsNotFound = "regional.settings_not_found";
    }

    /// <summary>Lo que MDM lee de los tenants de la suite, que administra SSM (D-082).</summary>
    public static class SuiteTenant
    {
        /// <summary>El tenant de la suite no existe o quien pide no puede verlo.</summary>
        public const string NotFound = "suite_tenant.not_found";
    }
}
