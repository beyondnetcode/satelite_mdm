using BeyondNetCode.Shell.Bootstrapper.Interface;
using Mdm.Infrastructure.Aop;

namespace Mdm.Presentation.Bootstrapping;

/// <summary>Los aspectos de los manejadores (D-087). Va después de <see cref="ApplicationBootstrapper"/>, que los registra.</summary>
public sealed class AopBootstrapper(WebApplicationBuilder builder) : IBootstrapper<WebApplicationBuilder>
{
    public WebApplicationBuilder? Result { get; } = builder;

    public void Run()
    {
        ArgumentNullException.ThrowIfNull(Result);
        Result.Services.AddMdmAop();
    }
}
