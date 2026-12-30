using BeyondNetCode.Shell.Bootstrapper.Interface;
using Mdm.Application;

namespace Mdm.Presentation.Bootstrapping;

/// <summary>Casos de uso y sus validadores.</summary>
public sealed class ApplicationBootstrapper(WebApplicationBuilder builder) : IBootstrapper<WebApplicationBuilder>
{
    public WebApplicationBuilder? Result { get; } = builder;

    public void Run()
    {
        ArgumentNullException.ThrowIfNull(Result);
        Result.Services.AddApplication();
    }
}
