using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Services;

namespace Mdm.Domain.Test.Services;

/// <summary>Catálogos de dos países, dos personas y un servicio en cada estado.</summary>
internal static class ServiceMother
{
    public static readonly DateOnly Today = new(2026, 12, 30);
    public static readonly DateTimeOffset Now = new(2026, 12, 30, 10, 0, 0, TimeSpan.Zero);

    public static readonly ServiceCatalogs Catalogs = new()
    {
        Categories = new Dictionary<string, bool> { ["CUSTOMS"] = true, ["TRANSPORT"] = true, ["INSURANCE"] = false },
        Units = new Dictionary<string, bool> { ["DAY"] = true, ["KG"] = true, ["OLD"] = false },
        Profiles = new Dictionary<string, bool> { ["CARGO"] = true, ["VIEJO"] = false },
        RoleTypes = new Dictionary<string, bool> { ["CARRIER"] = true, ["RETIRED"] = false },
        Affectations = new Dictionary<string, TaxCode> { ["PE_10"] = new("PE", true), ["PE_99"] = new("PE", false), ["CL_IVA"] = new("CL", true) },
        Detractions = new Dictionary<string, TaxCode> { ["PE_037"] = new("PE", true), ["PE_000"] = new("PE", false) },
    };

    /// <summary>Ana mantiene; Bruno, además, aprueba.</summary>
    public static ServiceOperation By(string actor = "ana", ServiceCatalogs? catalogs = null) =>
        new(ActorId.Create(actor), Today, catalogs ?? Catalogs) { Now = Now, CanApprove = actor != "ana" };

    public static ServiceData Data() => new("Distribución", "TRANSPORT", "DAY") { ValidFrom = new DateOnly(2026, 1, 1) };

    public static TreatmentData Tax(string country = "PE", string code = "PE_10", string? detraction = null) =>
        new(country, code, detraction, new Validity(new DateOnly(2026, 1, 1), null));

    public static NewUsage Usage(UsageKind? kind = null, params TreatmentData[] treatments) =>
        new(kind ?? UsageKind.SALE, null, treatments.Length == 0 ? [Tax()] : treatments);

    public static Result<Service> Draft(ServiceData? data = null, params NewUsage[] usages) =>
        Service.Draft(new NewService(ServiceCode.Create("DIST-Z5"), data ?? Data(), usages.Length == 0 ? [Usage()] : usages), By());

    public static Service Requested(params NewUsage[] usages)
    {
        var service = Draft(null, usages).Value;
        Ok(service.RequestActivation(null, By()));
        return service;
    }

    public static Service Active(params NewUsage[] usages)
    {
        var service = Requested(usages);
        Ok(service.ApproveActivation(null, By("bruno")));
        return service;
    }

    public static Service In(ServiceStatus status)
    {
        var service = status == ServiceStatus.Draft || status == ServiceStatus.Discarded ? Draft().Value : Active();
        if (status == ServiceStatus.Discarded)
        {
            Ok(service.Discard(null, By()));
        }
        else if (status == ServiceStatus.Blocked)
        {
            Ok(service.Block(null, By("bruno")));
        }
        else if (status == ServiceStatus.Discontinued)
        {
            Ok(service.Discontinue("Ya no se presta", By("bruno")));
        }

        return service;
    }

    private static void Ok(Result result)
    {
        if (result.IsFailure)
        {
            throw new InvalidOperationException(result.Error);
        }
    }
}
