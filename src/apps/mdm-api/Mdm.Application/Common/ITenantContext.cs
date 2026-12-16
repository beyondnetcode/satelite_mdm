namespace Mdm.Application.Common;

/// <summary>
/// Puerto del tenant de la petición (ADR-0010 §3: el <c>tenant_id</c> sale de un JWT verificado). La
/// presentación lo implementa desde el claim firmado por UMS, nunca desde la ruta, una cabecera o el
/// cuerpo. La persistencia lo usa como filtro global: sin tenant no hay filas (falla cerrado).
/// </summary>
public interface ITenantContext
{
    /// <summary>Tenant del llamante, o <c>null</c> si el portador no trae uno válido.</summary>
    Guid? TenantId { get; }
}
