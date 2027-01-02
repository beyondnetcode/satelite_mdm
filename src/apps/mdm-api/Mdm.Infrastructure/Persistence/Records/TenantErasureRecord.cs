namespace Mdm.Infrastructure.Persistence.Records;

/// <summary>
/// Fila de <c>mdm.TenantErasures</c>: el borrado de los datos de un tenant que SSM pidió y aún no ha terminado (D-127). Mientras existe, la API no
/// atiende a ese tenant. Desaparece cuando ya no queda nada que borrar.
/// </summary>
public sealed class TenantErasureRecord
{
    public Guid TenantId { get; set; }

    /// <summary>Se borra lo creado hasta este instante; nulo si se borra todo.</summary>
    public DateTimeOffset? CreatedUntil { get; set; }

    /// <summary>Cuándo llegó la última petición.</summary>
    public DateTimeOffset RequestedAt { get; set; }

    /// <summary>Sube con cada petición que llega con el borrado pendiente: quien borra solo quita la fila si no ha cambiado.</summary>
    public int Revision { get; set; }

    /// <summary>Fallos seguidos desde el último avance.</summary>
    public int Attempts { get; set; }

    /// <summary>No se trabaja antes de este instante.</summary>
    public DateTimeOffset NextAttemptAt { get; set; }

    public string? LastError { get; set; }

    /// <summary>El último lote confirmado; antes del primero, cuándo se pidió o, si esperaba turno, cuándo terminó el anterior.</summary>
    public DateTimeOffset LastProgressAt { get; set; }
}
