using BeyondNetCode.Shell.Ddd;
using Mdm.Domain.ExternalSystems;
using Mdm.Infrastructure.Persistence.Records;

namespace Mdm.Infrastructure.Persistence;

/// <summary>Traducción entre el sistema externo y sus filas.</summary>
internal static class ExternalSystemRecordMapper
{
    public static ExternalSystem ToExternalSystem(ExternalSystemRecord row) => ExternalSystem.Load(new ExternalSystemSnapshot(row.Id, row.Code, ToData(row), Of<ExternalSystemStatus>(row.StatusId))
    {
        Audit = AuditMapper.ToProps(row),
        Version = row.Version,
    });

    /// <summary>Vuelca el agregado sobre su fila, nueva o rastreada: EF emite solo lo que cambió. Nada se quita, así que solo añade o corrige.</summary>
    public static void Apply(ExternalSystem system, ExternalSystemRecord row)
    {
        var data = system.Data;
        row.Code = system.Code.GetValue();
        row.Name = data.Name;
        row.Description = data.Description;
        row.OriginId = (byte)data.Origin.Id;
        row.AcceptsReferences = data.AcceptsReferences;
        row.StatusId = (byte)system.Status.Id;
        row.Version = system.Version;
        AuditMapper.Apply(system.Audit.GetValue(), row);
        foreach (var item in data.Instances)
        {
            var entry = Entry(row, row.Instances, item.Code);
            (entry.Name, entry.IsActive) = (item.Name, item.IsActive);
        }

        foreach (var item in data.ObjectTypes)
        {
            var entry = Entry(row, row.ObjectTypes, item.Code);
            (entry.Name, entry.IsActive, entry.AppliesTo) = (item.Name, item.IsActive, (byte)item.AppliesTo);
        }
    }

    private static ExternalSystemData ToData(ExternalSystemRecord row) => new(row.Name, Of<SystemOrigin>(row.OriginId), row.AcceptsReferences)
    {
        Description = row.Description,
        Instances = [.. row.Instances.OrderBy(i => i.Code, StringComparer.Ordinal).Select(i => new ExternalSystemInstance(i.Code, i.Name, i.IsActive))],
        ObjectTypes = [.. row.ObjectTypes.OrderBy(t => t.Code, StringComparer.Ordinal)
            .Select(t => new ExternalSystemObjectType(t.Code, t.Name, t.IsActive, (ExternalObjectKinds)t.AppliesTo))],
    };

    private static T Entry<T>(ExternalSystemRecord row, List<T> entries, string code)
        where T : ExternalSystemEntryRecord, new()
    {
        var entry = entries.Find(e => e.Code == code);
        if (entry is null)
        {
            entry = new T { TenantId = row.TenantId, ExternalSystemId = row.Id, Code = code };
            entries.Add(entry);
        }

        return entry;
    }

    private static T Of<T>(byte id)
        where T : DomainEnumeration =>
        DomainEnumeration.FromValue<T>(id) ?? throw new InvalidOperationException($"Identificador {id} desconocido en {typeof(T).Name}.");
}
