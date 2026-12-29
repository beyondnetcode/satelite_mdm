using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Parties;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lee el vínculo y, del socio, su nombre, su identificador fiscal y si hoy sigue siendo empresa del grupo.</summary>
internal sealed class TenantCompanyReadStore(MdmDbContext dbContext) : ITenantCompanyReadStore
{
    public async Task<TenantCompanyDto> GetAsync(DateOnly day, CancellationToken ct)
    {
        var empty = new TenantCompanyDto(dbContext.CurrentTenantId);
        var link = await dbContext.TenantCompanies.AsNoTracking().SingleOrDefaultAsync(ct).ConfigureAwait(false);
        if (link is null)
        {
            return empty;
        }

        var party = PartyRecordMapper.ToParty(await dbContext.Parties.AsNoTracking()
            .Include(p => p.Identifiers).Include(p => p.Roles).AsSplitQuery()
            .SingleAsync(p => p.Id == link.PartyId, ct).ConfigureAwait(false));
        var fiscal = await dbContext.IdentifierSchemes.AsNoTracking().Where(s => s.IsFiscal).Select(s => s.Code).ToListAsync(ct).ConfigureAwait(false);
        return empty with
        {
            PartyId = party.PartyId,
            Code = party.Code.GetValue(),
            LegalName = party.Names.LegalName,
            TradeName = party.Names.TradeName,
            TaxId = TaxIdOf(party, fiscal, day),
            IsCurrentCompany = party.IsCurrentCompany(day),
            Version = link.Version,
            CreatedAt = link.CreatedAt,
            CreatedBy = link.CreatedBy,
            UpdatedAt = link.UpdatedAt,
            UpdatedBy = link.UpdatedBy,
        };
    }

    /// <summary>El primario si es fiscal; si no, otro fiscal vigente. Los identificadores ya llegan con el primario delante.</summary>
    private static TaxIdDto? TaxIdOf(Party party, List<string> fiscal, DateOnly day) => party.Identifiers
        .Where(i => i.Validity.Includes(day) && fiscal.Contains(i.Key.SchemeCode))
        .Select(i => new TaxIdDto(i.Key.CountryCode, i.Key.SchemeCode, i.Key.Value))
        .FirstOrDefault();
}
