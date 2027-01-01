using Microsoft.AspNetCore.Mvc;
using Mdm.Application.Services;
using Mdm.Application.Services.Commands;
using Mdm.Presentation.Endpoints.Parties;
using Mdm.Presentation.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Endpoints.Services;

/// <summary>
/// Usos (S-13 a S-17) y tratamientos tributarios (S-18 a S-20) de un servicio. Antes de la primera activación los cambia quien mantiene; después,
/// quien aprueba: eso depende del servicio y lo decide el caso de uso.
/// </summary>
internal static class ServiceUsageEndpoints
{
    private const string Usages = "/{serviceId:guid}/usages";

    // Una clase que no existe no es una ruta: 404.
    internal const string Usage = Usages + "/{usageKind:regex(^(SALE|PURCHASE)$)}";

    private const string Treatments = Usage + "/tax-treatments";

    public static void MapServiceUsages(this RouteGroupBuilder services)
    {
        services.MapPost(Usages, AddUsageAsync).RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapPut(Usage, ([AsParameters] ServiceUsageCall c, [FromBody] UpdateUsageRequest? body) =>
                ServiceEndpoints.ChangeAsync(c.Service, version => new ChangeServiceUsageCommand(c.ServiceId, version, c.Kind, body?.RequiredSupplierRoleTypeCode)))
            .RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapUsageTransition((HttpMethods.Delete, Usage), UsageTransition.Remove).RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapUsageTransition((HttpMethods.Post, Usage + "/block"), UsageTransition.Block).RequireAuthorization(MdmPolicies.ServicesApprove);
        services.MapUsageTransition((HttpMethods.Post, Usage + "/unblock"), UsageTransition.Unblock).RequireAuthorization(MdmPolicies.ServicesApprove);

        services.MapPost(Treatments, AddTreatmentAsync).RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapPost(Treatments + "/{taxTreatmentId:guid}/end", ([AsParameters] TaxTreatmentCall c, [FromBody] EndValidityRequest? body) =>
                ServiceEndpoints.ChangeAsync(c.Service, version => new EndTaxTreatmentCommand(c.ServiceId, version, c.Target) { ValidTo = body?.ValidTo, Reason = body?.Reason }))
            .RequireAuthorization(MdmPolicies.ServicesMaintain);
        services.MapDelete(Treatments + "/{taxTreatmentId:guid}", ([AsParameters] TaxTreatmentCall c) =>
                ServiceEndpoints.ChangeAsync(c.Service, version => new RemoveTaxTreatmentCommand(c.ServiceId, version, c.Target)))
            .RequireAuthorization(MdmPolicies.ServicesMaintain);
    }

    // S-13
    private static async Task<IResult> AddUsageAsync([AsParameters] ServiceCall c, [FromBody] UsageInput? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var usage = body ?? new UsageInput(null);
        var written = await c.Sender.Send(new AddServiceUsageCommand(c.ServiceId, precondition.Version, usage), c.Ct).ConfigureAwait(false);
        return written.ToCreated(c.Http, w => new CreatedResource(
            $"{ServiceEndpoints.Root}/{c.ServiceId}/usages/{usage.Kind}", w.Version, new UsageCreatedResponse(usage.Kind!, w.Version)));
    }

    // S-18
    private static async Task<IResult> AddTreatmentAsync([AsParameters] ServiceUsageCall c, [FromBody] TaxTreatmentInput? body)
    {
        var precondition = ETags.ReadIfMatch(c.Http);
        if (precondition.Failure is not null)
        {
            return precondition.Failure;
        }

        var command = new AddTaxTreatmentCommand(c.ServiceId, precondition.Version, c.Kind, body ?? new TaxTreatmentInput(null, null));
        var written = await c.Sender.Send(command, c.Service.Ct).ConfigureAwait(false);
        return written.ToCreated(c.Http, w => new CreatedResource(
            $"{ServiceEndpoints.Root}/{c.ServiceId}/usages/{c.UsageKind}/tax-treatments/{w.Id}", w.Version, new CreatedResponse(w.Id, w.Version)));
    }

    private static RouteHandlerBuilder MapUsageTransition(this RouteGroupBuilder services, (string Method, string Route) at, UsageTransition transition) =>
        services.MapMethods(at.Route, [at.Method], ([AsParameters] ServiceUsageCall c, [FromBody] ActionRequest? body) =>
            ServiceEndpoints.ChangeAsync(c.Service, version => new ChangeServiceUsageStatusCommand(c.ServiceId, version, c.Kind, transition) { Reason = body?.Reason }));
}
