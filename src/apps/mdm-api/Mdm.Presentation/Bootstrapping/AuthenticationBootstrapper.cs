using BeyondNetCode.Shell.Bootstrapper.Interface;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.Bootstrapping;

/// <summary>El portador de UMS y las políticas por alcance (ADR-0157, ADR-0230).</summary>
public sealed class AuthenticationBootstrapper(WebApplicationBuilder builder) : IBootstrapper<WebApplicationBuilder>
{
    public WebApplicationBuilder? Result { get; } = builder;

    public void Run()
    {
        ArgumentNullException.ThrowIfNull(Result);
        Result.Services.AddMdmAuthentication(Result.Environment);
    }
}
