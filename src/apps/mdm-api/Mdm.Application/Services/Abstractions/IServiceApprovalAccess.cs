namespace Mdm.Application.Services.Abstractions;

/// <summary>
/// ¿Puede aprobar quien hace la petición? Tras la primera activación, editar un servicio es cosa de quien aprueba (API-MDM-004 §2.1): es un
/// permiso que depende del estado, así que lo pregunta el caso de uso y no la ruta.
/// </summary>
public interface IServiceApprovalAccess
{
    Task<bool> CanApproveAsync();
}
