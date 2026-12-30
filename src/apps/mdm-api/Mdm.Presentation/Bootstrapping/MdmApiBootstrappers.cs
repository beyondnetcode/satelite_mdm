using BeyondNetCode.Shell.Bootstrapper.Impl;
using BeyondNetCode.Shell.Bootstrapper.Interface;

namespace Mdm.Presentation.Bootstrapping;

/// <summary>
/// La composición de la API en bloques de la shell (D-087), en orden: Infrastructure completa los puertos de Application y
/// los aspectos envuelven los manejadores que Application ya registró.
/// </summary>
public static class MdmApiBootstrappers
{
    /// <summary>Los bloques, en el orden en que se ejecutan.</summary>
    public static IReadOnlyList<IBootstrapper<WebApplicationBuilder>> Create(WebApplicationBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);
        return
        [
            new ProblemDetailsAndJsonBootstrapper(builder),
            new ApplicationBootstrapper(builder),
            new InfrastructureBootstrapper(builder),
            new AopBootstrapper(builder),
            new AuthenticationBootstrapper(builder),
            new TransportSecurityBootstrapper(builder),
        ];
    }

    /// <summary>Ejecuta los bloques sobre <paramref name="builder"/>.</summary>
    public static WebApplicationBuilder AddMdmApi(this WebApplicationBuilder builder)
    {
        var composite = new CompositeBootstrapper();
        foreach (var bootstrapper in Create(builder))
        {
            composite.Add(bootstrapper);
        }

        composite.Run();
        return builder;
    }
}
