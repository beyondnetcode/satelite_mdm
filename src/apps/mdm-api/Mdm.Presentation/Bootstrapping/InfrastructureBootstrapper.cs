using BeyondNetCode.Shell.Bootstrapper.Interface;
using Mdm.Infrastructure;

namespace Mdm.Presentation.Bootstrapping;

/// <summary>Base de datos, geocodificador, mensajería y procesos de fondo.</summary>
public sealed class InfrastructureBootstrapper(WebApplicationBuilder builder) : IBootstrapper<WebApplicationBuilder>
{
    public WebApplicationBuilder? Result { get; } = builder;

    public void Run()
    {
        ArgumentNullException.ThrowIfNull(Result);
        Result.Services.AddInfrastructure(Result.Configuration);
    }
}
