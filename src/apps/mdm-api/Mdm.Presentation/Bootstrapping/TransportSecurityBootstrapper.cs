using BeyondNetCode.Shell.Bootstrapper.Interface;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.Bootstrapping;

/// <summary>Límites de peticiones y de cuerpo, cabeceras de seguridad, HTTPS y proxies de confianza (MDM-SEC-07).</summary>
public sealed class TransportSecurityBootstrapper(WebApplicationBuilder builder) : IBootstrapper<WebApplicationBuilder>
{
    public WebApplicationBuilder? Result { get; } = builder;

    public void Run()
    {
        ArgumentNullException.ThrowIfNull(Result);
        Result.AddMdmHttpHardening();
    }
}
