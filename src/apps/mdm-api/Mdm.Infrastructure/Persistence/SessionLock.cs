using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// El bloqueo que deja un único proceso de fondo activo por base: <c>sp_getapplock</c> de sesión, sin espera. Se toma en la misma conexión
/// con que el proceso lee y escribe; si esa conexión cae, SQL Server lo suelta y otra réplica lo releva. Una petición puede, en cambio,
/// esperar su turno (<see cref="WaitAsync"/>).
/// </summary>
internal sealed class SessionLock : IAsyncDisposable
{
    public const string Outbox = "mdm.outbox";
    public const string Republish = "mdm.outbox.republish";
    public const string Imports = "mdm_geo.imports";
    public const string Successions = "mdm_geo.successions";

    /// <summary>Las altas de relaciones de un tenant, de una en una (D-114).</summary>
    public static string RelationshipsOf(Guid tenantId) => $"mdm.party_relationships.{tenantId}";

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
        var (taken, isHeld) = await AcquireAsync(context, name, ct).ConfigureAwait(false);
        return isHeld ? taken : null;
    }

    /// <summary>Espera su turno hasta quince segundos; si no llega, falla como cualquier espera agotada en la base.</summary>
    public static async Task<SessionLock> WaitAsync(MdmDbContext context, string name, CancellationToken ct)
    {
        var (taken, isHeld) = await AcquireAsync(context, name, ct, 15_000).ConfigureAwait(false);
        return isHeld ? taken : throw new TimeoutException($"No se obtuvo el bloqueo '{name}' a tiempo.");
    }

#pragma warning disable S107 // Dónde, qué bloqueo y cuánto se espera.
    private static async Task<(SessionLock Taken, bool IsHeld)> AcquireAsync(MdmDbContext context, string name, CancellationToken ct, int timeout = 0)
#pragma warning restore S107
    {
        // Abierta a mano para que EF Core use la misma sesión en todo el trabajo; la cierra el DbContext al liberarse.
        await context.Database.OpenConnectionAsync(ct).ConfigureAwait(false);
        var taken = new SessionLock((SqlConnection)context.Database.GetDbConnection(), name);
        var result = await taken.ExecuteAsync(
            "DECLARE @r int; EXEC @r = sp_getapplock @Resource = @name, @LockMode = 'Exclusive', @LockOwner = 'Session', @LockTimeout = @timeout; SELECT @r;",
            ct,
            timeout).ConfigureAwait(false);
        return (taken, result is >= 0);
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

    private async Task<int?> ExecuteAsync(string sql, CancellationToken ct, int timeout = 0)
    {
        await using var command = _connection.CreateCommand();
#pragma warning disable CA2100 // Las sentencias son constantes de esta clase; el nombre viaja como parámetro.
        command.CommandText = sql;
#pragma warning restore CA2100
        command.Parameters.Add(new SqlParameter("@name", SqlDbType.NVarChar, 255) { Value = _name });
        command.Parameters.Add(new SqlParameter("@timeout", SqlDbType.Int) { Value = timeout });
        return await command.ExecuteScalarAsync(ct).ConfigureAwait(false) as int?;
    }
}
