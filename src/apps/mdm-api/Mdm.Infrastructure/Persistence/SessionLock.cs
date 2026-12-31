using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// El bloqueo que deja un único proceso de fondo activo por base: <c>sp_getapplock</c> de sesión, sin espera. Se toma en la misma conexión
/// con que el proceso lee y escribe; si esa conexión cae, SQL Server lo suelta y otra réplica lo releva.
/// </summary>
internal sealed class SessionLock : IAsyncDisposable
{
    public const string Outbox = "mdm.outbox";
    public const string Republish = "mdm.outbox.republish";
    public const string Imports = "mdm_geo.imports";
    public const string Successions = "mdm_geo.successions";

    private readonly SqlConnection _connection;
    private readonly string _name;

    private SessionLock(SqlConnection connection, string name)
    {
        _connection = connection;
        _name = name;
    }

    /// <summary>Toma el bloqueo, o devuelve <c>null</c> si lo tiene otro proceso.</summary>
    public static async Task<SessionLock?> TryAcquireAsync(MdmDbContext context, string name, CancellationToken ct)
    {
        // Abierta a mano para que EF Core use la misma sesión en todo el trabajo; la cierra el DbContext al liberarse.
        await context.Database.OpenConnectionAsync(ct).ConfigureAwait(false);
        var taken = new SessionLock((SqlConnection)context.Database.GetDbConnection(), name);
        var result = await taken.ExecuteAsync(
            "DECLARE @r int; EXEC @r = sp_getapplock @Resource = @name, @LockMode = 'Exclusive', @LockOwner = 'Session', @LockTimeout = 0; SELECT @r;", ct).ConfigureAwait(false);
        return result is >= 0 ? taken : null;
    }

    /// <summary>Se pregunta al motor: SqlClient puede reabrir la conexión sin avisar, y la sesión nueva no tiene el bloqueo.</summary>
    public async Task<bool> IsHeldAsync(CancellationToken ct) =>
        await ExecuteAsync("SELECT CASE APPLOCK_MODE('public', @name, 'Session') WHEN 'Exclusive' THEN 1 ELSE 0 END;", ct).ConfigureAwait(false) == 1;

    public async ValueTask DisposeAsync()
    {
        if (_connection.State != ConnectionState.Open)
        {
            return;
        }

        try
        {
            // Sin el token del trabajo: al apagar también hay que soltarlo.
            await ExecuteAsync("DECLARE @r int; EXEC @r = sp_releaseapplock @Resource = @name, @LockOwner = 'Session'; SELECT @r;", CancellationToken.None).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is SqlException or InvalidOperationException)
        {
            // Que la conexión no vuelva al pool con el bloqueo tomado.
            SqlConnection.ClearPool(_connection);
        }
    }

    private async Task<int?> ExecuteAsync(string sql, CancellationToken ct)
    {
        await using var command = _connection.CreateCommand();
#pragma warning disable CA2100 // Las sentencias son constantes de esta clase; el nombre viaja como parámetro.
        command.CommandText = sql;
#pragma warning restore CA2100
        command.Parameters.Add(new SqlParameter("@name", SqlDbType.NVarChar, 255) { Value = _name });
        return await command.ExecuteScalarAsync(ct).ConfigureAwait(false) as int?;
    }
}
