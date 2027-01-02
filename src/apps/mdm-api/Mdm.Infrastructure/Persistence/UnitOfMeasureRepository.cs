using BeyondNetCode.Shell.Ddd;
using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Regional;
using Mdm.Domain.Units;
using Mdm.Infrastructure.Persistence.Records;
using Microsoft.EntityFrameworkCore;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Repositorio de unidades sobre <c>mdm.UnitsOfMeasure</c>. Lee rastreado, escribe por diferencias y confirma con la unidad de trabajo.</summary>
internal sealed class UnitOfMeasureRepository(MdmDbContext dbContext) : IUnitOfMeasureRepository
{
    public async Task<IAsyncDisposable> LockAsync(CancellationToken cancellationToken = default) =>
        await SessionLock.WaitAsync(dbContext, SessionLock.ServiceCatalogs, cancellationToken).ConfigureAwait(false);

    public async Task<UnitOfMeasure?> GetAsync(string code, CancellationToken cancellationToken = default)
    {
        var row = await FindAsync(code, cancellationToken).ConfigureAwait(false);
        return row is null ? null : UnitOfMeasure.Load(ToSnapshot(row));
    }

    public Task AddAsync(UnitOfMeasure unit, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(unit);
        cancellationToken.ThrowIfCancellationRequested();
        var audit = unit.Audit.GetValue();
        var row = new UnitOfMeasureRecord
        {
            Id = unit.UnitId,
            Code = unit.Code.GetValue(),
            CreatedAt = Instants.ToOffset(audit.CreatedAt),
            CreatedBy = audit.CreatedBy,
        };
        Apply(unit, row);
        dbContext.UnitsOfMeasure.Add(row);
        return Task.CompletedTask;
    }

    public async Task UpdateAsync(UnitOfMeasure unit, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(unit);
        var row = await FindAsync(unit.Code.GetValue(), cancellationToken).ConfigureAwait(false)
            ?? throw new ConcurrencyConflictException("La unidad ya no existe en el catálogo.");
        Apply(unit, row);
        row.UpdatedAt = Instants.ToOffset(unit.Audit.GetValue().UpdatedAt);
        row.UpdatedBy = unit.Audit.GetValue().UpdatedBy;
        dbContext.Entry(row).Property(u => u.Version).OriginalValue = unit.PersistedVersion;
    }

    private async Task<UnitOfMeasureRecord?> FindAsync(string code, CancellationToken ct) =>
        dbContext.UnitsOfMeasure.Local.FirstOrDefault(u => string.Equals(u.Code, code, StringComparison.Ordinal))
        ?? await dbContext.UnitsOfMeasure.Include(u => u.TaxCodes).FirstOrDefaultAsync(u => u.Code == code, ct).ConfigureAwait(false);

    private void Apply(UnitOfMeasure unit, UnitOfMeasureRecord row)
    {
        var data = unit.Data;
        row.Name = data.Name;
        row.UnEce20Code = data.UnEce20Code;
        row.DimensionId = (byte?)data.Dimension?.Id;
        row.MeasurementSystemId = (byte?)data.MeasurementSystem?.Id;
        row.ReferenceUnEce20Code = data.Conversion?.ReferenceUnEce20Code;
        row.Factor = data.Conversion?.Factor;
        row.IsActive = unit.Status == UnitStatus.Active;
        row.Version = unit.Version;
        ApplyTaxCodes(data.TaxCodes, row);
    }

    private void ApplyTaxCodes(IReadOnlyList<UnitTaxCode> taxCodes, UnitOfMeasureRecord row)
    {
        dbContext.RemoveRange(row.TaxCodes.Where(stored => taxCodes.All(t => t.CountryCode != stored.CountryCode)).ToList());
        foreach (var taxCode in taxCodes)
        {
            var stored = row.TaxCodes.FirstOrDefault(t => t.CountryCode == taxCode.CountryCode);
            if (stored is null)
            {
                row.TaxCodes.Add(new UnitOfMeasureTaxCodeRecord { UnitId = row.Id, CountryCode = taxCode.CountryCode, Code = taxCode.Code });
            }
            else
            {
                stored.Code = taxCode.Code;
            }
        }
    }

    private static UnitOfMeasureSnapshot ToSnapshot(UnitOfMeasureRecord row) => new(
        row.Id,
        row.Code,
        new UnitOfMeasureData(row.Name)
        {
            UnEce20Code = row.UnEce20Code,
            TaxCodes = [.. row.TaxCodes.Select(t => new UnitTaxCode(t.CountryCode, t.Code))],
            Dimension = row.DimensionId is { } dimension ? DomainEnumeration.FromValue<UnitDimension>(dimension) : null,
            MeasurementSystem = row.MeasurementSystemId is { } system ? DomainEnumeration.FromValue<MeasurementSystem>(system) : null,
            Conversion = row is { ReferenceUnEce20Code: { } reference, Factor: { } factor } ? new UnitConversion(reference, factor) : null,
        },
        UnitStatus.Of(row.IsActive))
    {
        // La carga inicial no dice quién creó la fila ni cuándo; por eso tampoco se escribe al cambiarla.
        Audit = new AuditProps { CreatedBy = row.CreatedBy ?? string.Empty, CreatedAt = Instants.ToUtcDateTime(row.CreatedAt ?? DateTimeOffset.UnixEpoch), TimeSpan = string.Empty },
        Version = row.Version,
    };
}
