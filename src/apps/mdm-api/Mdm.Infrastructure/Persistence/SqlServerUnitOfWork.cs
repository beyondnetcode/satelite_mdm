using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Unidad de trabajo sobre SQL Server. Los repositorios comparten su <see cref="MdmDbContext"/>, así que un solo guardado confirma el
/// agregado y su asiento de auditoría en la misma transacción. Traduce los fallos del motor a excepciones de la aplicación.
/// </summary>
public sealed class SqlServerUnitOfWork(MdmDbContext dbContext) : IUnitOfWork
{
    private const string ServiceHistoryKey = "PK_ServiceHistory";

    public async Task SaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await dbContext.SaveChangesAsync(ct).ConfigureAwait(false);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            throw new ConcurrencyConflictException("La versión persistida del agregado no coincide con la esperada.", ex);
        }
        catch (DbUpdateException ex) when (SqlServerErrors.TryGetUniqueViolation(ex, out var constraint))
        {
            // Dos escrituras desde la misma versión numeran igual su historial: si este se inserta antes de comprobar la versión, el choque es el mismo.
            if (constraint == ServiceHistoryKey)
            {
                throw new ConcurrencyConflictException("Otra escritura ya ocupó esa versión del historial.", ex);
            }

            throw new DuplicateKeyConflictException(constraint, ex);
        }
    }
}
