using Mdm.Application.ExternalSystems.Abstractions;
using Mdm.Application.ExternalSystems.DTOs;
using Mdm.Domain.ExternalSystems;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Lectura de los sistemas externos, sin rastreo. El tenant lo aplica el filtro global del contexto.</summary>
internal sealed class ExternalSystemReadStore(MdmDbContext dbContext) : IExternalSystemReadStore
{
    private IQueryable<ExternalSystemRecord> Rows => dbContext.ExternalSystems.AsNoTracking().Include(s => s.Instances).Include(s => s.ObjectTypes).AsSplitQuery();

    public async Task<IReadOnlyList<ExternalSystemDto>> ListAsync(bool includeInactive, CancellationToken ct)
    {
        var active = (byte)ExternalSystemStatus.Active.Id;
        var rows = await Rows.Where(s => includeInactive || s.StatusId == active).OrderBy(s => s.Code).ToListAsync(ct).ConfigureAwait(false);
        return [.. rows.Select(ToDto)];
    }

    public async Task<ExternalSystemDto?> GetAsync(string code, CancellationToken ct)
    {
        var row = await Rows.FirstOrDefaultAsync(s => s.Code == code, ct).ConfigureAwait(false);
        return row is null ? null : ToDto(row);
    }

    private static ExternalSystemDto ToDto(ExternalSystemRecord row)
    {
        var system = ExternalSystemRecordMapper.ToExternalSystem(row);
        var data = system.Data;
        return new ExternalSystemDto(row.Id, row.Code, row.Name, row.Description)
        {
            Origin = data.Origin.Name,
            AcceptsReferences = row.AcceptsReferences,
            Instances = [.. data.Instances.Select(i => new ExternalSystemInstanceDto(i.Code, i.Name, i.IsActive))],
            ObjectTypes = [.. data.ObjectTypes.Select(t => new ExternalSystemObjectTypeDto(t.Code, t.Name, t.IsActive, ExternalObjectKindNames.Of(t.AppliesTo)))],
            IsActive = system.Status == ExternalSystemStatus.Active,
            Version = row.Version,
            CreatedAt = row.CreatedAt,
            CreatedBy = row.CreatedBy,
            UpdatedAt = row.UpdatedAt,
            UpdatedBy = row.UpdatedBy,
        };
    }
}
