using Mdm.Application.BusinessUnits;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.BusinessUnits;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de unidades de negocio sobre <c>mdm.BusinessUnits</c>. Lee rastreado, escribe por diferencias y confirma con la unidad de trabajo.</summary>
internal sealed class BusinessUnitRepository(MdmDbContext dbContext) : IBusinessUnitRepository
{
    public async Task<BusinessUnit?> GetAsync(string code, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(code, cancellationToken).ConfigureAwait(false);
        return row is null
            ? null
            : BusinessUnit.Load(new BusinessUnitSnapshot(row.Id, row.Code, row.Name, BusinessUnitStatus.Of(row.IsActive))
            {
                Description = row.Description,
                Audit = AuditMapper.ToProps(row),
                Version = row.Version,
            });
    }

    public Task AddAsync(BusinessUnit unit, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(unit);
        cancellationToken.ThrowIfCancellationRequested();
        var row = new BusinessUnitRecord { Id = unit.BusinessUnitId, Code = unit.Code.GetValue() };
        Apply(unit, row);
        dbContext.BusinessUnits.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(BusinessUnit unit, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(unit);
        var row = await FindAsync(unit.Code.GetValue(), cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La unidad de negocio ya no existe en el catálogo.");
        Apply(unit, row);
        dbContext.Entry(row).Property(u => u.Version).OriginalValue = unit.PersistedVersion;
    }

    private async Task<BusinessUnitRecord?> FindAsync(string code, CancellationToken ct) =>
        dbContext.BusinessUnits.Local.FirstOrDefault(u => string.Equals(u.Code, code, StringComparison.Ordinal))
        ?? await dbContext.BusinessUnits.FirstOrDefaultAsync(u => u.Code == code, ct).ConfigureAwait(false);

    private static void Apply(BusinessUnit unit, BusinessUnitRecord row)
    {
        row.Name = unit.Data.Name.GetValue();
        row.Description = unit.Data.Description.OrNull();
        row.IsActive = unit.Status == BusinessUnitStatus.Active;
        row.Version = unit.Version;
        AuditMapper.Apply(unit.Audit.GetValue(), row);
    }
}

/// <summary>Lectura del catálogo de unidades de negocio, sin rastreo.</summary>
internal sealed class BusinessUnitReadStore(MdmDbContext dbContext) : IBusinessUnitReadStore
{
    public async Task<IReadOnlyList<BusinessUnitDto>> ListAsync(CancellationToken ct)
    {
        var rows = await dbContext.BusinessUnits.AsNoTracking().OrderBy(u => u.Code).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(ToDto)];
    }

    public async Task<BusinessUnitDto?> GetAsync(string code, CancellationToken ct)
    {
        var row = await dbContext.BusinessUnits.AsNoTracking().FirstOrDefaultAsync(u => u.Code == code, ct).ConfigureAwait(false);
        return row is null ? null : ToDto(row);
    }

    private static BusinessUnitDto ToDto(BusinessUnitRecord row) => new(row.Code, row.Name, row.Description, row.IsActive, row.Version)
    {
        CreatedAt = row.CreatedAt,
        CreatedBy = row.CreatedBy,
        UpdatedAt = row.UpdatedAt,
        UpdatedBy = row.UpdatedBy,
    };
}
