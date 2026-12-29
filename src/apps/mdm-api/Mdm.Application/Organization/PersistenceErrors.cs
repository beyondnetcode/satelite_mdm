namespace Mdm.Application.Organization;

using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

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
        [DuplicateKeyConflictException.TenantCode] = DomainErrors.Tenant.CodeNotUnique,
        [DuplicateKeyConflictException.TenantCompanyReference] = DomainErrors.Tenant.CompanyReferenceNotUnique,
        [DuplicateKeyConflictException.TenantBranchCode] = DomainErrors.Tenant.BranchCodeNotUnique,
        [DuplicateKeyConflictException.PartyCode] = PartyErrors.CodeNotUnique,
        [DuplicateKeyConflictException.PartyIdentifier] = PartyErrors.IdentifierDuplicate,
        [DuplicateKeyConflictException.LocationCode] = LocationErrors.CodeNotUnique,
        [DuplicateKeyConflictException.LocationIdentifier] = LocationErrors.IdentifierDuplicate,
        [DuplicateKeyConflictException.GeoImportFile] = GeoImportErrors.DuplicateFile,
        [DuplicateKeyConflictException.PlaceName] = PlaceNameErrors.Duplicate,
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
