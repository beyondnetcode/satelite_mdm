using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

internal static class ErasureQueries
{
    /// <summary>
    /// A partir de 5000 bloqueos en una sentencia, SQL Server los cambia por uno de toda la tabla, que es de todos los tenants: nadie más podría
    /// escribir en ella hasta confirmar el lote.
    /// </summary>
    private const int MaxRowsPerStatement = 4000;

    /// <summary>Borra todas esas filas, en las sentencias que hagan falta. Un lote de pocos servicios o socios puede tener muchas partes.</summary>
    public static async Task EraseAsync<TRow>(this IQueryable<TRow> rows, CancellationToken ct)
    {
        int erased;
        do
        {
            erased = await rows.Take(MaxRowsPerStatement).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        }
        while (erased == MaxRowsPerStatement);
    }
}
