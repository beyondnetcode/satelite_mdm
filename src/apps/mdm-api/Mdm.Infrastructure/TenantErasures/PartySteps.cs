using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.TenantErasures;

/// <summary>Los socios de negocio (D-074), cada uno con todo lo suyo en el mismo lote.</summary>
internal sealed class PartySteps(ErasureData data)
{
    /// <summary>Una relación (D-114) sale si se borra uno de sus dos extremos: no existe con uno solo.</summary>
    public async Task<Guid?> RelationshipsAsync(ErasureBatch batch, CancellationToken ct)
    {
        var erased = data.Erased<PartyRecord>();
        var ids = await ErasureData.TakeAsync(
            data.Own<PartyRelationshipRecord>().Where(r => erased.Any(p => p.Id == r.FromPartyId || p.Id == r.ToPartyId)).Select(r => r.Id), batch, ct).ConfigureAwait(false);
        await data.Own<PartyRelationshipRecord>().Where(r => ids.Contains(r.Id)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return ids.Count == 0 ? null : ids[^1];
    }

    /// <summary>Primero los que no son la empresa del rol de otro: borrar antes la empresa arrastraría los roles de todos sus clientes.</summary>
    public async Task<Guid?> OthersAsync(ErasureBatch batch, CancellationToken ct)
    {
        var roles = data.Own<PartyRoleRecord>();
        var ids = await ErasureData.TakeAsync(
            data.Erased<PartyRecord>().Where(p => !roles.Any(r => r.CompanyPartyId == p.Id && r.PartyId != p.Id)).Select(p => p.Id), batch, ct).ConfigureAwait(false);
        return await EraseAsync(ids, ct).ConfigureAwait(false);
    }

    /// <summary>
    /// Solo quedan las empresas. Las que tienen un rol ante otra van en su mismo lote, aunque pase del tamaño: así ninguna pierde un rol antes que lo
    /// demás.
    /// </summary>
    public async Task<Guid?> CompaniesAsync(ErasureBatch batch, CancellationToken ct)
    {
        var erased = data.Erased<PartyRecord>();
        var ids = await ErasureData.TakeAsync(erased.Select(p => p.Id), batch, ct).ConfigureAwait(false);
        var all = ids.ToHashSet();
        for (var companies = ids; companies.Count > 0;)
        {
            var current = companies;
            var holders = await data.Own<PartyRoleRecord>()
                .Where(r => r.CompanyPartyId != null && current.Contains(r.CompanyPartyId.Value) && erased.Any(p => p.Id == r.PartyId))
                .Select(r => r.PartyId).Distinct().ToListAsync(ct).ConfigureAwait(false);
            companies = holders.FindAll(all.Add);
        }

        await EraseAsync([.. all], ct).ConfigureAwait(false);
        return ids.Count == 0 ? null : ids[^1];
    }

    /// <summary>
    /// El vínculo con la empresa del tenant (D-080) sale con su socio, y una referencia externa (D-118), con su socio, su sede o su rol.
    /// </summary>
    private async Task<Guid?> EraseAsync(List<Guid> ids, CancellationToken ct)
    {
        if (ids.Count == 0)
        {
            return null;
        }

        await data.Own<TenantCompanyRecord>().Where(c => ids.Contains(c.PartyId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.Own<ExternalReferenceRecord>().Where(x => x.PartyId != null && ids.Contains(x.PartyId.Value)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await data.EraseUnitsAsync(data.Own<PartyBusinessUnitRecord>().Where(a => ids.Contains(a.PartyId)), ct).ConfigureAwait(false);
        await ErasePartsAsync<PartyRoleRecord>(ids, ct).ConfigureAwait(false);
        var sites = data.Own<EstablishmentRecord>().Where(e => ids.Contains(e.PartyId));
        await data.Own<EstablishmentPurposeRecord>().Where(x => sites.Any(e => e.Id == x.EstablishmentId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        var fillingSites = data.Own<FillingSiteRecord>().Where(s => ids.Contains(s.PartyId));
        await data.Own<FillingZoneRecord>().Where(z => fillingSites.Any(s => s.Id == z.FillingSiteId)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        await ErasePartsAsync<FillingSiteRecord>(ids, ct).ConfigureAwait(false);
        await ErasePartsAsync<EstablishmentRecord>(ids, ct).ConfigureAwait(false);
        await ErasePartsAsync<PartyClassificationRecord>(ids, ct).ConfigureAwait(false);
        await ErasePartsAsync<PartyIdentifierRecord>(ids, ct).ConfigureAwait(false);
        await data.Own<PartyRecord>().Where(p => ids.Contains(p.Id)).ExecuteDeleteAsync(ct).ConfigureAwait(false);
        return ids[^1];
    }

    private Task ErasePartsAsync<TPart>(List<Guid> ids, CancellationToken ct)
        where TPart : PartyPartRecord => data.Own<TPart>().Where(x => ids.Contains(x.PartyId)).ExecuteDeleteAsync(ct);
}
