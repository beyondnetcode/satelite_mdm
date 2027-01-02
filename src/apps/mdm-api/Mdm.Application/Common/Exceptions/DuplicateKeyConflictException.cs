namespace Mdm.Application.Common.Exceptions;

/// <summary>
/// Una restricción de unicidad impidió guardar (carrera entre la verificación previa y el
/// INSERT). <see cref="Constraint"/> es el nombre del índice único del esquema; los handlers lo
/// mapean a su código de error.
/// </summary>
public sealed class DuplicateKeyConflictException : Exception
{
    public const string PartyCode = "UX_Parties_TenantId_Code";
    public const string ExternalSystemCode = "UX_ExternalSystems_TenantId_Code";

    /// <summary>La misma clave de un sistema externo, de un socio o de un servicio, aunque esté desvinculada (D-118).</summary>
    public const string ExternalReferenceKey = "UX_ExternalReferences_TenantId_Key";
    public const string LocationCode = "UX_Locations_TenantId_Code";

    /// <summary>Solo entre los que no tienen fecha de fin; los demás solapes los comprueba la escritura.</summary>
    public const string LocationIdentifier = "UX_LocationIdentifiers_TenantId_Key";
    /// <summary>El mismo archivo de la misma fuente, en un lote que no se rechazó ni falló.</summary>
    public const string GeoImportFile = "UX_ImportBatches_Source_Sha256_Open";
    public const string PartyIdentifier = "UX_PartyIdentifiers_TenantId_Key";

    /// <summary>El mismo nombre vigente, de la misma clase y en el mismo idioma, dos veces en un lugar.</summary>
    public const string PlaceName = "UX_GeoPlaceNames_Place_Lang_Kind_Name_Open";

    /// <summary>Un código es de un solo lugar para siempre. Registrar un lugar espera su turno, pero una importación no.</summary>
    public const string PlaceCode = "UX_OfficialCodes_SchemeId_Value";

    /// <summary>La ruta termina en el código, así que el mismo código bajo el mismo padre puede chocar antes aquí.</summary>
    public const string PlacePath = "UX_GeoPlaces_Path";

    /// <summary>Dos decisiones a la vez sobre la misma dirección.</summary>
    public const string AddressReview = "PK_SuccessionAddressReviews";

    /// <summary>Un código postal vigente por país.</summary>
    public const string PostalZoneCode = "UX_PostalZones_Country_Code_Open";

    /// <summary>Un país tiene una sola configuración regional: dos primeras declaraciones a la vez chocan aquí.</summary>
    public const string CountrySettings = "PK_CountrySettings";

    /// <summary>Claves alternativas: la de las monedas la referencian los países; la de las unidades y la de las categorías, los servicios.</summary>
    public const string CurrencyCode = "AK_Currencies_Code";
    public const string CurrencyNumericCode = "UX_Currencies_NumericCode";
    public const string UnitOfMeasureCode = "AK_UnitsOfMeasure_Code";
    public const string ServiceCategoryCode = "AK_ServiceCategories_Code";

    /// <summary>El código es la clave de su tabla; el oficial es único en su país.</summary>
    public const string TaxAffectationTypeCode = "PK_TaxAffectationTypes";
    public const string TaxAffectationTypeOfficialCode = "UX_TaxAffectationTypes_CountryCode_OfficialCode";
    public const string DetractionCode = "PK_DetractionCodes";
    public const string DetractionOfficialCode = "UX_DetractionCodes_CountryCode_OfficialCode";

    /// <summary>Dos cambios a la vez que añaden un tramo con el mismo inicio.</summary>
    public const string DetractionRate = "PK_DetractionRates";
    public const string BusinessUnitCode = "PK_BusinessUnits";
    public const string ServiceCode = "UX_Services_TenantId_Code";

    /// <summary>Dos cambios a la vez que añaden la misma moneda o la misma zona al país.</summary>
    public const string CountrySettingsCurrency = "PK_CountrySettingsCurrencies";
    public const string CountrySettingsTimeZone = "PK_CountrySettingsTimeZones";

    /// <summary>Dos primeros vínculos a la vez de la empresa del mismo tenant (D-080).</summary>
    public const string TenantCompany = "PK_TenantCompanies";

    public DuplicateKeyConflictException(string constraint)
        : base($"Violación de unicidad en '{constraint}'.")
    {
        Constraint = constraint;
    }

    public DuplicateKeyConflictException(string constraint, Exception innerException)
        : base($"Violación de unicidad en '{constraint}'.", innerException)
    {
        Constraint = constraint;
    }

    /// <summary>Nombre del índice o restricción única violada.</summary>
    public string Constraint { get; }
}
