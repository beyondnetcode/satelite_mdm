using Mdm.Application.Common;

namespace Mdm.Presentation.Security;

/// <summary>
/// <see cref="ITenantContext"/> desde el claim <c>tenant_id</c> del portador ya validado. Nunca desde la
/// ruta, la consulta, una cabecera o el cuerpo: el tenant lo afirma la firma de UMS (ADR-0010 §3).
/// </summary>
internal sealed class HttpContextTenantContext(IHttpContextAccessor accessor) : ITenantContext
{
    public Guid? TenantId => CurrentUserClaims.TenantOf(accessor.HttpContext?.User);
}
