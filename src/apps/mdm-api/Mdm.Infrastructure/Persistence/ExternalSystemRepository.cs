using Mdm.Application.Common.Exceptions;
using Mdm.Domain.ExternalSystems;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>
/// Repositorio de sistemas externos. Lee rastreado, escribe por diferencias y confirma con la unidad de trabajo del alcance. El tenant lo
/// aplica el filtro global.
/// </summary>
internal sealed class ExternalSystemRepository(MdmDbContext dbContext) : IExternalSystemRepository
{
    public async Task<ExternalSystem?> GetAsync(string code, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(code, cancellationToken).ConfigureAwait(false);
        return row is null ? null : ExternalSystemRecordMapper.ToExternalSystem(row);
    }

    public Task AddAsync(ExternalSystem system, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(system);
        cancellationToken.ThrowIfCancellationRequested();
        // El tenant forma parte de las claves: se fija antes de que EF empiece a rastrear la fila.
        var row = new ExternalSystemRecord { Id = system.ExternalSystemId, TenantId = dbContext.CurrentTenantId };
        ExternalSystemRecordMapper.Apply(system, row);
        dbContext.ExternalSystems.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(ExternalSystem system, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(system);
        var row = await FindAsync(system.Code.GetValue(), cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("El sistema externo ya no existe en el maestro.");
        ExternalSystemRecordMapper.Apply(system, row);
        dbContext.Entry(row).Property(s => s.Version).OriginalValue = system.PersistedVersion;
    }

    private async Task<ExternalSystemRecord?> FindAsync(string code, CancellationToken ct) =>
        dbContext.ExternalSystems.Local.FirstOrDefault(s => s.Code == code)
        ?? await dbContext.ExternalSystems.Include(s => s.Instances).Include(s => s.ObjectTypes).AsSplitQuery()
            .FirstOrDefaultAsync(s => s.Code == code, ct).ConfigureAwait(false);
}
