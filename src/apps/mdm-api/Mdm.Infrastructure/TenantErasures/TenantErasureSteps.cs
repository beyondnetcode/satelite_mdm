using Doukast.Tenancy.Projection;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Borra un lote y devuelve el último identificador que trató, o nulo si no queda ninguno.</summary>
internal delegate Task<Guid?> ErasureStep(ErasureBatch batch, CancellationToken ct);

/// <summary>
/// Borra físicamente lo que MDM guarda de un tenant cuando SSM lo pide (D-127). Es la única ruta de borrado físico del maestro, y va por lotes, cada
/// uno en su transacción.
///
/// <para><b>Qué se borra.</b> Si el tenant se eliminó, todo. Si empieza de cero, los socios, las ubicaciones, los sistemas externos y los servicios
/// creados hasta el instante que da SSM, cada uno con todo lo suyo; los creados después se conservan, porque el mensaje puede llegar cuando el tenant
/// ya volvió a cargar datos.</para>
///
/// <para><b>Qué se conserva siempre.</b> Los asientos de <c>AuditEntries</c>: la pista de auditoría es de solo inserción (ADR-0016) y no tiene claves
/// foráneas, así que sobrevive a lo que describe. También la fila de la proyección, que es del consumidor, y los datos de la plataforma, que no son
/// de ningún tenant.</para>
///
/// <para><b>El orden</b> deja que un corte entre dos lotes no parta un servicio ni un socio: primero se desliga lo que se conserva; los servicios van
/// antes que los socios, porque su asociación apunta a una empresa, y las empresas, después de quienes tienen un rol ante ellas.</para>
/// </summary>
internal static class TenantErasureSteps
{
    /// <summary>Siempre los mismos y en el mismo sitio: la petición puede cambiar entre un lote y el siguiente.</summary>
    public static IReadOnlyList<ErasureStep> Of(MdmDbContext dbContext, TenantErasure erasure)
    {
        var data = new ErasureData(dbContext, erasure);
        var detach = new DetachSteps(data);
        var catalogs = new CatalogSteps(data);
        var parties = new PartySteps(data);
        ErasureStep[] detaching = [detach.ServicesAsync, detach.RolesAsync, detach.SitesAsync, detach.LocationsAsync];
        return
        [
            .. detaching.Select(step => data.KeepsSome ? step : (_, _) => Task.FromResult<Guid?>(null)),
            catalogs.ServicesAsync,
            parties.RelationshipsAsync, parties.OthersAsync, parties.CompaniesAsync,
            catalogs.ParentsAsync, catalogs.LocationsAsync,
            catalogs.ReferencesAsync, catalogs.SystemUsesAsync, catalogs.SystemsAsync,
            catalogs.ReviewsAsync,
        ];
    }
}
