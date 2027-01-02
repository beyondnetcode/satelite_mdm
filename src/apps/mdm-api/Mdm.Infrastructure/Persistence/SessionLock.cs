using System.Data;
using System.Diagnostics;
using Mdm.Application.Common.Exceptions;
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
    public const string TenantErasures = "mdm.tenant_erasures";

    /// <summary>Quién cuelga de quién: registrar, mover, desactivar y reactivar un lugar, y aplicar una sucesión o un tramo de una importación.</summary>
    public const string PlaceTree = "mdm_geo.place_tree";

    /// <summary>
    /// Los catálogos de los servicios (códigos tributarios, categorías y unidades): lo comparten las escrituras de servicios, que los leen, y lo toma
    /// entero quien los mantiene (D-119, D-130). Uno solo para todos: así nadie espera en cruz. Conserva el nombre con que nació, para que durante un
    /// despliegue una réplica anterior siga esperando a esta.
    /// </summary>
    public const string ServiceCatalogs = "mdm.tax_catalogs";

    /// <summary>Las altas de identificadores de ubicación de un tenant, de una en una (D-130).</summary>
    public static string LocationIdentifiersOf(Guid tenantId) => $"mdm.location_identifiers.{tenantId}";

    /// <summary>Las altas de relaciones de un tenant, de una en una (D-114).</summary>
    public static string RelationshipsOf(Guid tenantId) => $"mdm.party_relationships.{tenantId}";

    /// <summary>La regla de roles de un tipo de relación: la comparten las altas y la toma entera quien la cambia (D-114).</summary>
    public static string RulesOf(string kindCode) => $"mdm.relationship_kind.{kindCode}";

    /// <summary>
    /// Cuánto espera su turno una petición, en total aunque tome dos. Menos que los quince segundos con que la web corta una petición por omisión:
    /// así llega el 503 y no un error de red (D-130).
    /// </summary>
    public static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private const string Exclusive = "Exclusive";
    private const string Shared = "Shared";

    private readonly SqlConnection _connection;
    private readonly string _name;
    private readonly string _mode;

    private SessionLock(SqlConnection connection, string name, string mode)
    {
        _connection = connection;
        _name = name;
        _mode = mode;
    }

    /// <summary>Toma el bloqueo, o devuelve <c>null</c> si lo tiene otro proceso.</summary>
    public static async Task<SessionLock?> TryAcquireAsync(MdmDbContext context, string name, CancellationToken ct)
    {
        var (taken, isHeld) = await AcquireAsync(context, name, Exclusive, 0, ct).ConfigureAwait(false);
        return isHeld ? taken : null;
    }

    /// <summary>Espera su turno hasta <see cref="Patience"/>; si no llega, <see cref="TurnTimeoutException"/>, que la API responde con un 503.</summary>
    public static Task<SessionLock> WaitAsync(MdmDbContext context, string name, CancellationToken ct) => WaitAsync(context, (name, Exclusive, Patience), ct);

    /// <summary>Como <see cref="WaitAsync(MdmDbContext, string, CancellationToken)"/>, pero a la vez que otros que también lo comparten.</summary>
    public static Task<SessionLock> WaitSharedAsync(MdmDbContext context, string name, CancellationToken ct) => WaitAsync(context, (name, Shared, Patience), ct);

    /// <summary>
    /// Dos turnos seguidos, el primero entero y el segundo compartido, que se reparten <see cref="Patience"/>: el segundo espera lo que quede. Si no
    /// llega, suelta el primero.
    /// </summary>
    public static async Task<(SessionLock First, SessionLock Second)> WaitBothAsync(
        MdmDbContext context, (string Exclusive, string Shared) names, CancellationToken ct)
    {
        var started = Stopwatch.GetTimestamp();
        var first = await WaitAsync(context, names.Exclusive, ct).ConfigureAwait(false);
        try
        {
            var left = Patience - Stopwatch.GetElapsedTime(started);
            return (first, await WaitAsync(context, (names.Shared, Shared, left > TimeSpan.Zero ? left : TimeSpan.Zero), ct).ConfigureAwait(false));
        }
        catch
        {
            await first.DisposeAsync().ConfigureAwait(false);
            throw;
        }
    }

    private static async Task<SessionLock> WaitAsync(MdmDbContext context, (string Name, string Mode, TimeSpan Patience) turn, CancellationToken ct)
    {
        var (taken, isHeld) = await AcquireAsync(context, turn.Name, turn.Mode, (int)turn.Patience.TotalMilliseconds, ct).ConfigureAwait(false);
        return isHeld ? taken : throw new TurnTimeoutException($"No se obtuvo el bloqueo '{turn.Name}' a tiempo.");
    }

#pragma warning disable S107 // Dónde, qué bloqueo, en qué modo y cuánto se espera.
    private static async Task<(SessionLock Taken, bool IsHeld)> AcquireAsync(MdmDbContext context, string name, string mode, int timeout, CancellationToken ct)
#pragma warning restore S107
    {
        // Abierta a mano para que EF Core use la misma sesión en todo el trabajo; la cierra el DbContext al liberarse.
        await context.Database.OpenConnectionAsync(ct).ConfigureAwait(false);
        var taken = new SessionLock((SqlConnection)context.Database.GetDbConnection(), name, mode);
        try
        {
            var result = await taken.ExecuteAsync(
                "DECLARE @r int; EXEC @r = sp_getapplock @Resource = @name, @LockMode = @mode, @LockOwner = 'Session', @LockTimeout = @timeout; SELECT @r;",
                ct,
                timeout).ConfigureAwait(false);
            return (taken, result is >= 0);
        }
        catch
        {
            // La cancelación puede llegar cuando el motor ya lo concedió: nadie más lo soltaría, y la conexión volvería al pool con él.
            await taken.DisposeAsync().ConfigureAwait(false);
            throw;
        }
    }

    /// <summary>Se pregunta al motor: SqlClient puede reabrir la conexión sin avisar, y la sesión nueva no tiene el bloqueo.</summary>
    public async Task<bool> IsHeldAsync(CancellationToken ct) =>
        await ExecuteAsync("SELECT CASE APPLOCK_MODE('public', @name, 'Session') WHEN @mode THEN 1 ELSE 0 END;", ct).ConfigureAwait(false) == 1;

    public async ValueTask DisposeAsync()
    {
        if (_connection.State != ConnectionState.Open)
        {
            return;
        }

        try
        {
            // Sin el token del trabajo: al apagar también hay que soltarlo.
            await ExecuteAsync(
                "IF APPLOCK_MODE('public', @name, 'Session') <> 'NoLock' EXEC sp_releaseapplock @Resource = @name, @LockOwner = 'Session';",
                CancellationToken.None).ConfigureAwait(false);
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
        command.Parameters.Add(new SqlParameter("@mode", SqlDbType.VarChar, 32) { Value = _mode });
        command.Parameters.Add(new SqlParameter("@timeout", SqlDbType.Int) { Value = timeout });
        return await command.ExecuteScalarAsync(ct).ConfigureAwait(false) as int?;
    }
}
