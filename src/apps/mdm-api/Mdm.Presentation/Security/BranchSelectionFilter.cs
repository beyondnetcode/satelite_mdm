using MediatR;
using Mdm.Application.Common;
using Mdm.Application.Organization.Branches.Queries;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.Security;

/// <summary>
/// Valida la sede seleccionada (<c>X-Branch-Id</c>) una vez por petición, en todo el grupo <c>/api/v1</c>. Corre
/// como filtro de endpoint, es decir, después de la autenticación y la autorización: sin portador válido la
/// respuesta sigue siendo 401 o 403 de la política. Cabecera inválida: 400 (<c>validation.failed</c> con
/// <c>errors["X-Branch-Id"]</c>). Sede que no existe en el tenant del portador, exista o no en otro: 403
/// (<c>auth.branch_forbidden</c>), registrado como evento de seguridad. Sin cabecera no consulta nada.
/// </summary>
internal sealed class BranchSelectionFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(next);
        var http = context.HttpContext;

        var header = BranchHeader.Read(http.Request);
        if (!header.IsValid)
        {
            return Problems.FromError(http, ApplicationErrors.Validation.BranchIdInvalid);
        }

        if (header.BranchId is null)
        {
            return await next(context).ConfigureAwait(false);
        }

        var sender = http.RequestServices.GetRequiredService<ISender>();
        var resolved = await sender.Send(new ResolveSelectedBranchQuery(), http.RequestAborted).ConfigureAwait(false);
        if (resolved.IsFailure)
        {
            if (resolved.Error == ApplicationErrors.BranchForbidden)
            {
                SecurityEvents.BranchDenied(http);
            }

            return Problems.FromError(http, resolved.Error);
        }

        return await next(context).ConfigureAwait(false);
    }
}
