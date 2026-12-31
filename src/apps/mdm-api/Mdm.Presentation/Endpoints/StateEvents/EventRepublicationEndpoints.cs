using MediatR;
using Mdm.Application.StateEvents;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;
using Microsoft.AspNetCore.Mvc;

namespace Mdm.Presentation.Endpoints.StateEvents;

/// <summary>Cuerpo de EV-01.</summary>
public sealed record RepublicationBody(string? Dataset, Guid? TenantId);

/// <summary>Volver a publicar el estado sin reiniciar (EV-01, D-096). Alcanza a todos los tenants: solo el interno.</summary>
public static class EventRepublicationEndpoints
{
    internal const string Root = "/api/v1/event-republications";

    public static IEndpointRouteBuilder MapEventRepublicationEndpoints(this IEndpointRouteBuilder app)
    {
        ArgumentNullException.ThrowIfNull(app);
        app.MapPost(Root, RepublishAsync).WithTags("StateEvents").RequireAuthorization(MdmPolicies.EventsRepublish);
        return app;
    }

    private static async Task<IResult> RepublishAsync(HttpContext http, ISender sender, [FromBody] RepublicationBody? body)
    {
        var done = await sender.Send(new RepublishStateCommand(body?.Dataset, body?.TenantId), http.RequestAborted).ConfigureAwait(false);
        return done.IsFailure ? done.ToProblem(http) : TypedResults.Ok(done.Value);
    }
}
