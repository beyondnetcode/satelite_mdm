using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.ServiceCategories;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de categorías de servicio sobre <c>mdm.ServiceCategories</c>. Lee rastreado, escribe por diferencias y confirma con la unidad de trabajo.</summary>
internal sealed class ServiceCategoryRepository(MdmDbContext dbContext) : IServiceCategoryRepository
{
    public async Task<IAsyncDisposable> LockAsync(CancellationToken cancellationToken = default) =>
        await SessionLock.WaitAsync(dbContext, SessionLock.ServiceCatalogs, cancellationToken).ConfigureAwait(false);

    public async Task<ServiceCategory?> GetAsync(string code, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(code, cancellationToken).ConfigureAwait(false);
        return row is null ? null : ServiceCategory.Load(ToSnapshot(row));
    }

    public Task AddAsync(ServiceCategory category, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(category);
        cancellationToken.ThrowIfCancellationRequested();
        var audit = category.Audit.GetValue();
        var row = new ServiceCategoryRecord
        {
            Id = category.CategoryId,
            Code = category.Code.GetValue(),
            CreatedAt = Instants.ToOffset(audit.CreatedAt),
            CreatedBy = audit.CreatedBy,
        };
        Apply(category, row);
        dbContext.ServiceCategories.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(ServiceCategory category, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(category);
        var row = await FindAsync(category.Code.GetValue(), cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La categoría ya no existe en el catálogo.");
        Apply(category, row);
        row.UpdatedAt = Instants.ToOffset(category.Audit.GetValue().UpdatedAt);
        row.UpdatedBy = category.Audit.GetValue().UpdatedBy;
        dbContext.Entry(row).Property(c => c.Version).OriginalValue = category.PersistedVersion;
    }

    private async Task<ServiceCategoryRecord?> FindAsync(string code, CancellationToken ct) =>
        dbContext.ServiceCategories.Local.FirstOrDefault(c => string.Equals(c.Code, code, StringComparison.Ordinal))
        ?? await dbContext.ServiceCategories.FirstOrDefaultAsync(c => c.Code == code, ct).ConfigureAwait(false);

    private static void Apply(ServiceCategory category, ServiceCategoryRecord row)
    {
        row.Name = category.Name.GetValue();
        row.IsActive = category.Status == CategoryStatus.Active;
        row.Version = category.Version;
    }

    private static ServiceCategorySnapshot ToSnapshot(ServiceCategoryRecord row) => new(row.Id, row.Code, row.Name, CategoryStatus.Of(row.IsActive))
    {
        // La carga inicial no dice quién creó la fila ni cuándo; por eso tampoco se escribe al cambiarla.
        Audit = new AuditProps { CreatedBy = row.CreatedBy ?? string.Empty, CreatedAt = Instants.ToUtcDateTime(row.CreatedAt ?? DateTimeOffset.UnixEpoch), TimeSpan = string.Empty },
        Version = row.Version,
    };
}
