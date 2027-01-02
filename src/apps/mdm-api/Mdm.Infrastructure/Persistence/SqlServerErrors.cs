using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Traduce errores de SQL Server a las preguntas de la aplicación, para que ni los handlers ni el
/// dominio conozcan los números del motor.
/// </summary>
internal static partial class SqlServerErrors
{
    /// <summary>Fila duplicada en un índice único.</summary>
    private const int DuplicateKeyRowInUniqueIndex = 2601;

    /// <summary>Violación de restricción PRIMARY KEY o UNIQUE.</summary>
    private const int UniqueConstraintViolation = 2627;

    /// <summary>Violación de clave foránea o de una restricción CHECK.</summary>
    private const int ConstraintConflict = 547;

    private const int DeadlockVictim = 1205;
    private const int LockTimeout = 1222;
    private const int CommandTimeout = -2;

    private static readonly string[] KnownIndexes =
    [
        DuplicateKeyConflictException.CountrySettings,
        DuplicateKeyConflictException.CountrySettingsCurrency,
        DuplicateKeyConflictException.CountrySettingsTimeZone,
        DuplicateKeyConflictException.CurrencyCode,
        DuplicateKeyConflictException.CurrencyNumericCode,
        DuplicateKeyConflictException.UnitOfMeasureCode,
        DuplicateKeyConflictException.ServiceCategoryCode,
        DuplicateKeyConflictException.TaxAffectationTypeCode,
        DuplicateKeyConflictException.TaxAffectationTypeOfficialCode,
        DuplicateKeyConflictException.DetractionCode,
        DuplicateKeyConflictException.DetractionOfficialCode,
        DuplicateKeyConflictException.DetractionRate,
        DuplicateKeyConflictException.BusinessUnitCode,
        DuplicateKeyConflictException.ServiceCode,
        DuplicateKeyConflictException.PartyCode,
        DuplicateKeyConflictException.PartyIdentifier,
        DuplicateKeyConflictException.LocationCode,
        DuplicateKeyConflictException.LocationIdentifier,
        DuplicateKeyConflictException.ExternalSystemCode,
        DuplicateKeyConflictException.ExternalReferenceKey,
        DuplicateKeyConflictException.GeoImportFile,
        DuplicateKeyConflictException.PlaceName,
        DuplicateKeyConflictException.PlaceCode,
        DuplicateKeyConflictException.PlacePath,
        DuplicateKeyConflictException.PostalZoneCode,
        DuplicateKeyConflictException.AddressReview,
        DuplicateKeyConflictException.TenantCompany,
    ];

    /// <summary>
    /// <c>true</c> si el fallo es una violación de unicidad; <paramref name="constraint"/> es el
    /// nombre del índice o restricción. El mensaje de SQL Server se traduce con el idioma del
    /// inicio de sesión, así que se busca primero el nombre conocido y solo después una forma
    /// genérica de nombre con prefijo (<c>UX_</c>, <c>UQ_</c>, <c>PK_</c>).
    /// </summary>
    public static bool TryGetUniqueViolation(DbUpdateException exception, out string constraint)
    {
        constraint = string.Empty;
        if (exception.InnerException is not SqlException sql
            || sql.Number is not (DuplicateKeyRowInUniqueIndex or UniqueConstraintViolation))
        {
            return false;
        }

        var message = sql.Message;
        constraint = KnownIndexes.FirstOrDefault(n => message.Contains(n, StringComparison.Ordinal))
            ?? ConstraintNamePattern().Match(message) switch
            {
                { Success: true } match => match.Groups[1].Value,
                _ => "desconocido",
            };
        return true;
    }

    /// <summary>¿Apunta todavía algo a lo que se borra?</summary>
    public static bool IsConstraintConflict(Exception exception) => NumberOf(exception) == ConstraintConflict;

    /// <summary>¿Se cedió ante otra transacción o se agotó el tiempo? Con menos filas puede salir bien.</summary>
    public static bool IsContention(Exception exception) => NumberOf(exception) is DeadlockVictim or LockTimeout or CommandTimeout;

    /// <summary>¿Lo eligió SQL Server para deshacer un abrazo mortal? No quedó nada hecho: se puede repetir tal cual.</summary>
    public static bool IsDeadlock(Exception exception) => NumberOf(exception) == DeadlockVictim;

    /// <summary>El número con que SQL Server identifica el error; nulo si no vino de él.</summary>
    public static int? NumberOf(Exception exception) => (exception as SqlException ?? exception.InnerException as SqlException)?.Number;

    [GeneratedRegex("'((?:UX|UQ|PK)_[^']+)'")]
    private static partial Regex ConstraintNamePattern();
}
