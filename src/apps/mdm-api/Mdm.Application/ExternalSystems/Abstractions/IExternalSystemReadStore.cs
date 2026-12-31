namespace Mdm.Application.ExternalSystems.Abstractions;

using Mdm.Application.ExternalSystems.DTOs;

/// <summary>Puerto de lectura de los sistemas externos. Solo ve los del tenant de la petición (ADR-0010).</summary>
public interface IExternalSystemReadStore
{
    /// <summary>Todos los que hay, por código: son pocos y el catálogo no se pagina.</summary>
    Task<IReadOnlyList<ExternalSystemDto>> ListAsync(bool includeInactive, CancellationToken ct);

    /// <summary>Por su código exacto; nulo si no existe.</summary>
    Task<ExternalSystemDto?> GetAsync(string code, CancellationToken ct);
}
