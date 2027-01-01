namespace Mdm.Application.Common;

using Mdm.Application.Common.Exceptions;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;
using Mdm.Domain.Regional;
using Mdm.Domain.ServiceCategories;
using Mdm.Domain.Services;
using Mdm.Domain.TaxCatalogs;
using Mdm.Domain.Units;

/// <summary>
/// Convierte los conflictos de persistencia (excepciones de la unidad de trabajo) en códigos de
/// error: la regla es del dominio, pero la carrera solo la detecta el motor al guardar.
/// </summary>
internal static class PersistenceErrors
{
    /// <summary>
    /// Guarda y traduce <see cref="ConcurrencyConflictException"/> y <see cref="DuplicateKeyConflictException"/>.
    /// Una restricción desconocida no se oculta: la excepción se propaga.
    /// </summary>
    public static async Task<Result> TrySaveAsync(this IUnitOfWork unitOfWork, CancellationToken ct)
    {
        try
        {
            await unitOfWork.SaveChangesAsync(ct).ConfigureAwait(false);
            return Result.Success();
        }
        catch (ConcurrencyConflictException)
        {
            return Result.Failure(ApplicationErrors.VersionMismatch);
        }
        catch (DuplicateKeyConflictException ex) when (CodeOf(ex.Constraint) is not null)
        {
            return Result.Failure(CodeOf(ex.Constraint)!);
        }
    }

    private static readonly Dictionary<string, string> Codes = new(StringComparer.Ordinal)
    {
        [DuplicateKeyConflictException.PartyCode] = PartyErrors.CodeNotUnique,
        [DuplicateKeyConflictException.PartyIdentifier] = PartyErrors.IdentifierDuplicate,
        [DuplicateKeyConflictException.LocationCode] = LocationErrors.CodeNotUnique,
        [DuplicateKeyConflictException.LocationIdentifier] = LocationErrors.IdentifierDuplicate,
        [DuplicateKeyConflictException.ExternalSystemCode] = ExternalSystemErrors.CodeDuplicate,
        [DuplicateKeyConflictException.ExternalReferenceKey] = ExternalReferenceErrors.KeyDuplicate,
        [DuplicateKeyConflictException.CurrencyCode] = CurrencyErrors.CodeNotUnique,
        [DuplicateKeyConflictException.CurrencyNumericCode] = CurrencyErrors.NumericCodeNotUnique,
        [DuplicateKeyConflictException.UnitOfMeasureCode] = UnitOfMeasureErrors.CodeNotUnique,
        [DuplicateKeyConflictException.ServiceCategoryCode] = ServiceCategoryErrors.CodeNotUnique,
        [DuplicateKeyConflictException.TaxAffectationTypeCode] = TaxCatalogKind.TaxAffectationType.Errors.CodeNotUnique,
        [DuplicateKeyConflictException.TaxAffectationTypeOfficialCode] = TaxCatalogKind.TaxAffectationType.Errors.OfficialCodeNotUnique,
        [DuplicateKeyConflictException.DetractionCode] = TaxCatalogKind.DetractionCode.Errors.CodeNotUnique,
        [DuplicateKeyConflictException.DetractionOfficialCode] = TaxCatalogKind.DetractionCode.Errors.OfficialCodeNotUnique,
        // Otra persona cambió antes los tramos.
        [DuplicateKeyConflictException.DetractionRate] = ApplicationErrors.VersionMismatch,
        [DuplicateKeyConflictException.BusinessUnitCode] = BusinessUnitErrors.CodeDuplicate,
        [DuplicateKeyConflictException.ServiceCode] = ServiceErrors.CodeNotUnique,
        [DuplicateKeyConflictException.GeoImportFile] = GeoImportErrors.DuplicateFile,
        [DuplicateKeyConflictException.PlaceName] = PlaceNameErrors.Duplicate,
        [DuplicateKeyConflictException.PlaceCode] = SuccessionErrors.CodeDuplicate,
        [DuplicateKeyConflictException.PlacePath] = SuccessionErrors.CodeDuplicate,
        [DuplicateKeyConflictException.PostalZoneCode] = PostalZoneErrors.CodeDuplicate,
        // Otra persona del tenant decidió primero sobre esa dirección.
        [DuplicateKeyConflictException.AddressReview] = ApplicationErrors.VersionMismatch,
        // Otra persona vinculó primero la empresa del tenant.
        [DuplicateKeyConflictException.TenantCompany] = ApplicationErrors.VersionMismatch,
        // Otra persona guardó primero la configuración del país: es una versión que cambió, no un duplicado (RS-03 → 412).
        [DuplicateKeyConflictException.CountrySettings] = ApplicationErrors.VersionMismatch,
        [DuplicateKeyConflictException.CountrySettingsCurrency] = ApplicationErrors.VersionMismatch,
        [DuplicateKeyConflictException.CountrySettingsTimeZone] = ApplicationErrors.VersionMismatch,
    };

    private static string? CodeOf(string constraint) => Codes.GetValueOrDefault(constraint);
}
