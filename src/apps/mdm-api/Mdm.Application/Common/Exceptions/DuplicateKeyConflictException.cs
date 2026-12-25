namespace Mdm.Application.Common.Exceptions;

/// <summary>
/// Una restricción de unicidad impidió guardar (carrera entre la verificación previa y el
/// INSERT). <see cref="Constraint"/> es el nombre del índice único del esquema; los handlers lo
/// mapean a su código de error.
/// </summary>
public sealed class DuplicateKeyConflictException : Exception
{
    public const string TenantCode = "UX_Tenants_Code";
    public const string TenantCompanyReference = "UX_Tenants_CompanyReference";
    public const string TenantBranchCode = "UX_TenantBranches_TenantId_Code";

    public const string PartyCode = "UX_Parties_TenantId_Code";
    public const string PartyIdentifier = "UX_PartyIdentifiers_TenantId_Key";

    /// <summary>Un país tiene una sola configuración regional: dos primeras declaraciones a la vez chocan aquí.</summary>
    public const string CountrySettings = "PK_CountrySettings";

    /// <summary>Dos cambios a la vez que añaden la misma moneda o la misma zona al país.</summary>
    public const string CountrySettingsCurrency = "PK_CountrySettingsCurrencies";
    public const string CountrySettingsTimeZone = "PK_CountrySettingsTimeZones";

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
