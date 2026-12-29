using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Parties;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio de la empresa del tenant (D-080). El filtro global deja ver como mucho una fila, la del tenant de la petición; confirma
/// con la unidad de trabajo del alcance, que comparte el <c>DbContext</c>.
/// </summary>
internal sealed class TenantCompanyRepository(MdmDbContext dbContext) : ITenantCompanyRepository
{
    public async Task<TenantCompany?> GetAsync(CancellationToken cancellationToken = default)
    {
        var record = await dbContext.TenantCompanies.SingleOrDefaultAsync(cancellationToken).ConfigureAwait(false);
        return record is null ? null : TenantCompany.Load(record.PartyId, record.Version, AuditMapper.ToProps(record));
    }

    public Task AddAsync(TenantCompany company, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(company);
        cancellationToken.ThrowIfCancellationRequested();
        var record = new TenantCompanyRecord { TenantId = dbContext.CurrentTenantId };
        Apply(company, record);
        dbContext.TenantCompanies.Add(record);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(TenantCompany company, CancellationToken cancellationToken = default) =>
        Apply(company, await FindAsync(company, cancellationToken).ConfigureAwait(false));

    public async Task RemoveAsync(TenantCompany company, CancellationToken cancellationToken = default) =>
        dbContext.TenantCompanies.Remove(await FindAsync(company, cancellationToken).ConfigureAwait(false));

    /// <summary>La fila rastreada, con la versión que leyó el agregado como valor esperado.</summary>
    private async Task<TenantCompanyRecord> FindAsync(TenantCompany company, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(company);
        var record = await dbContext.TenantCompanies.SingleOrDefaultAsync(ct).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El tenant ya no tiene empresa.");
        dbContext.Entry(record).Property(c => c.Version).OriginalValue = company.PersistedVersion;
        return record;
    }

    private static void Apply(TenantCompany company, TenantCompanyRecord record)
    {
        record.PartyId = company.PartyId;
        record.Version = company.Version;
        AuditMapper.Apply(company.Audit, record);
    }
}
