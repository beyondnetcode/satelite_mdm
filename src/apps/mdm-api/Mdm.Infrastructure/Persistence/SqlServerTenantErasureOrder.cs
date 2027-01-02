using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Apunta que SSM pidió borrar los datos de un tenant; no borra nada (D-127). Escribe la fila en la transacción con que el consumidor guarda la
/// proyección: o quedan las dos cosas, o ninguna.
///
/// <para>Si ya había un borrado pendiente, se funden: borrarlo todo gana siempre y, si no, el instante mayor. El bloqueo de rango hace que dos
/// consumidores a la vez no den de alta la fila dos veces ni pierdan una petición.</para>
/// </summary>
internal sealed class SqlServerTenantErasureOrder(MdmDbContext dbContext, TimeProvider clock) : ITenantDataEraser
{
    public Task EraseAsync(TenantErasure erasure, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(erasure);
        var now = clock.GetUtcNow();
        return dbContext.Database.ExecuteSqlAsync(
            $"""
            UPDATE [mdm].[TenantErasures] WITH (UPDLOCK, HOLDLOCK)
            SET [CreatedUntil] = CASE
                    WHEN [CreatedUntil] IS NULL OR {erasure.CreatedUntil} IS NULL THEN NULL
                    WHEN [CreatedUntil] > {erasure.CreatedUntil} THEN [CreatedUntil]
                    ELSE {erasure.CreatedUntil} END,
                [RequestedAt] = {now}, [Revision] = [Revision] + 1, [Attempts] = 0, [NextAttemptAt] = {now}
            WHERE [TenantId] = {erasure.TenantId};
            IF @@ROWCOUNT = 0
                INSERT INTO [mdm].[TenantErasures] ([TenantId], [CreatedUntil], [RequestedAt], [Revision], [Attempts], [NextAttemptAt], [LastProgressAt])
                VALUES ({erasure.TenantId}, {erasure.CreatedUntil}, {now}, 1, 0, {now}, {now});
            """,
            ct);
    }
}
