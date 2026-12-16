using Mdm.Application.Common;

namespace Mdm.Presentation.Security;

/// <summary>
/// <see cref="IBranchContext"/> desde la cabecera <c>X-Branch-Id</c>. A diferencia del tenant, la sede sí la
/// elige el cliente: por eso solo acota dentro del tenant del portador y <see cref="BranchSelectionFilter"/>
/// comprueba que le pertenece antes de llegar al endpoint.
///
/// <para>Una cabecera inválida nunca llega aquí por <c>/api/v1</c> (el filtro responde 400 antes). Si llegara por
/// otro camino, devuelve <see cref="Guid.Empty"/>, que ninguna sede tiene: falla cerrado, como el tenant, y no
/// se interpreta como «sin sede».</para>
/// </summary>
internal sealed class HttpContextBranchContext(IHttpContextAccessor accessor) : IBranchContext
{
    public Guid? SelectedBranchId
    {
        get
        {
            var request = accessor.HttpContext?.Request;
            if (request is null)
            {
                return null;
            }

            var header = BranchHeader.Read(request);
            return header.IsValid ? header.BranchId : Guid.Empty;
        }
    }
}
