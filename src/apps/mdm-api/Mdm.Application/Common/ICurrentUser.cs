namespace Mdm.Application.Common;

/// <summary>
/// Puerto del usuario autenticado de la petición. La presentación lo implementa desde los claims
/// del token; la aplicación solo necesita el identificador para auditoría y bitácora.
/// </summary>
public interface ICurrentUser
{
    /// <summary>Identificador del sujeto autenticado, o <c>null</c> si no hay sesión.</summary>
    string? ActorId { get; }

    /// <summary>
    /// Correlación de la petición: el <c>trace-id</c> W3C si hay traza y, si no, el identificador que le da el servidor. <c>null</c> fuera de una
    /// petición. Con <c>traceparent</c> lo elige quien llama: sirve para seguir una petición, no como prueba.
    /// </summary>
    string? CorrelationId { get; }
}
