using Doukast.Tenancy.Projection;
using Microsoft.EntityFrameworkCore;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Borra físicamente lo que MDM guarda de un tenant cuando SSM lo pide: sus organizaciones, sus sedes y la bitácora de estas, y sus
/// socios de negocio.
/// Es la única ruta de borrado físico del maestro, y corre en la transacción con que el consumidor guarda la proyección.
///
/// <para><b>Qué se borra.</b> Si el tenant se eliminó, todo. Si empieza de cero, las organizaciones creadas hasta el instante
/// que da SSM, cada una con todas sus sedes y su bitácora; las creadas después se conservan, porque el mensaje puede llegar
/// cuando el tenant ya volvió a cargar datos.</para>
///
/// <para><b>Una filial nueva de una matriz borrada</b> se conserva y queda sin matriz, que el modelo admite: así no se pierde
/// un dato nuevo ni sobrevive uno que el tenant pidió borrar. Sube su versión, para que una edición empezada con la matriz
/// anterior choque por concurrencia en vez de volver a escribirla.</para>
///
/// <para><b>Qué se conserva siempre.</b> Los asientos de <c>AuditEntries</c>: la pista de auditoría es de solo inserción
/// (ADR-0016) y no tiene claves foráneas, así que sobrevive a lo que describe. También la fila de la proyección, que es del
/// consumidor, y los datos de la plataforma (monedas, países, configuración regional, unidades y catálogos de Party), que no son de ningún tenant.</para>
///
/// <para><b>Sin filtro global.</b> El consumidor no tiene tenant de petición y el filtro no dejaría ver ninguna fila: cada
/// sentencia lo ignora de forma explícita y acota por el tenant recibido, a través de la organización dueña de la fila.</para>
/// </summary>
internal sealed class SqlServerTenantDataEraser(MdmDbContext dbContext) : ITenantDataEraser
{
    private static readonly string[] IgnoredFilters = [MdmDbContext.TenantFilter];

    public async Task EraseAsync(TenantErasure erasure, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(erasure);
        var own = dbContext.Tenants.IgnoreQueryFilters(IgnoredFilters).Where(t => t.TenantId == erasure.TenantId);
        var erased = own;
        if (erasure.CreatedUntil is { } until)
        {
            erased = own.Where(t => t.CreatedAt <= until);
            await DetachNewSubsidiariesAsync(own.Where(t => t.CreatedAt > until), erased, ct).ConfigureAwait(false);
        }

        // Las claves foráneas no borran en cascada: primero la bitácora, luego las sedes y al final las organizaciones.
        await dbContext.BranchLifecycleEntries.IgnoreQueryFilters(IgnoredFilters)
            .Where(e => erased.Any(t => t.Id == e.TenantId))
            .ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.TenantBranches.IgnoreQueryFilters(IgnoredFilters)
            .Where(b => erased.Any(t => t.Id == b.TenantId))
            .ExecuteDeleteAsync(ct).ConfigureAwait(false);

        // Matriz y filiales salen en una sola sentencia: SQL Server comprueba FK_Tenants_ParentTenantId al terminarla. Si una
        // organización de otro tenant colgara de una de estas (no debería existir), la clave foránea rechaza el borrado
        // entero y el mensaje acaba en la DLQ: no se cambian datos de otro tenant para completarlo.
        await erased.ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await ErasePartiesAsync(erasure, ct).ConfigureAwait(false);
    }

    /// <summary>
    /// Socios de negocio (D-074), con la misma regla: todos, o los creados hasta el instante que da SSM. El rol de uno que se
    /// conserva ante una empresa que se borra también se borra: dejarlo sin empresa lo ampliaría a todo el tenant.
    /// </summary>
    private async Task ErasePartiesAsync(TenantErasure erasure, CancellationToken ct)
    {
        var own = dbContext.Parties.IgnoreQueryFilters(IgnoredFilters).Where(p => p.TenantId == erasure.TenantId);
        var erased = erasure.CreatedUntil is { } until ? own.Where(p => p.CreatedAt <= until) : own;
        var roles = dbContext.PartyRoles.IgnoreQueryFilters(IgnoredFilters).Where(r => r.TenantId == erasure.TenantId);
        var orphanRoles = roles.Where(r => erased.Any(p => p.Id == r.CompanyPartyId) && !erased.Any(p => p.Id == r.PartyId));

        await own.Where(p => orphanRoles.Any(r => r.PartyId == p.Id))
            .ExecuteUpdateAsync(setters => setters.SetProperty(p => p.Version, p => p.Version + 1), ct).ConfigureAwait(false);
        await roles.Where(r => erased.Any(p => p.Id == r.PartyId || p.Id == r.CompanyPartyId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await dbContext.EstablishmentPurposes.IgnoreQueryFilters(IgnoredFilters)
            .Where(x => dbContext.Establishments.IgnoreQueryFilters(IgnoredFilters)
                .Any(e => e.Id == x.EstablishmentId && erased.Any(p => p.Id == e.PartyId)))
            .ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await ErasePartsAsync(dbContext.Establishments, erased, ct).ConfigureAwait(false);
        await ErasePartsAsync(dbContext.PartyClassifications, erased, ct).ConfigureAwait(false);
        await ErasePartsAsync(dbContext.PartyIdentifiers, erased, ct).ConfigureAwait(false);
        await erased.ExecuteDeleteAsync(ct).ConfigureAwait(false);
    }

    private static Task ErasePartsAsync<TPart>(IQueryable<TPart> parts, IQueryable<PartyRecord> erased, CancellationToken ct)
        where TPart : PartyPartRecord =>
        parts.IgnoreQueryFilters(IgnoredFilters).Where(x => erased.Any(p => p.Id == x.PartyId)).ExecuteDeleteAsync(ct);

    /// <summary>Deja sin matriz las organizaciones que se conservan y cuya matriz se va a borrar.</summary>
    private static Task DetachNewSubsidiariesAsync(IQueryable<TenantRecord> kept, IQueryable<TenantRecord> erased, CancellationToken ct) =>
        kept.Where(t => erased.Any(parent => parent.Id == t.ParentTenantId))
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(t => t.ParentTenantId, (Guid?)null)
                    .SetProperty(t => t.Version, t => t.Version + 1),
                ct);
}
