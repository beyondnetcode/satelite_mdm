using System.Reflection;
using BeyondNetCode.Shell.Aop;
using BeyondNetCode.Shell.Aop.Microsoft.Extensions.DependencyInjection.Aspects.Installer;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Application;
using Mdm.Application.Common.Aop;
using ShellLogger = BeyondNetCode.Shell.Aop.Aspects.ILogger;

namespace Mdm.Infrastructure.Aop;

/// <summary>
/// Cableado de los aspectos de la shell (D-087): cada manejador de MediatR con un aspecto en su <c>Handle</c> se envuelve en un
/// proxy que lo aplica. Va después de <c>AddApplication</c>, porque sustituye el registro de MediatR: queda uno por contrato.
/// </summary>
public static class AopRegistration
{
    private static readonly MethodInfo AddProxy = typeof(ServiceCollectionExtension)
        .GetMethods(BindingFlags.Public | BindingFlags.Static)
        .Single(m => m.Name == nameof(ServiceCollectionExtension.AddAopProxy)
            && m.IsGenericMethodDefinition
            && m.GetGenericArguments().Length == 2);

    /// <summary>Registra los aspectos, el adaptador de trazas de MDM y un proxy por manejador decorado.</summary>
    public static IServiceCollection AddMdmAop(this IServiceCollection services)
    {
        ArgumentNullException.ThrowIfNull(services);
        services.AddAop();
        services.AddKeyedTransient<ShellLogger, MdmAspectLogger>(typeof(IMdmLogger));
        foreach (var (service, implementation) in DecoratedHandlers(ApplicationAssembly.Reference))
        {
            Unregister(services, service, implementation);
            AddProxy.MakeGenericMethod(service, implementation).Invoke(null, [services, ServiceLifetime.Scoped]);
        }

        return services;
    }

    /// <summary>Los manejadores con algún aspecto en su <c>Handle</c>, con el contrato de MediatR que cumplen.</summary>
    internal static IEnumerable<(Type Service, Type Implementation)> DecoratedHandlers(Assembly assembly) =>
        Handlers(assembly).Where(h => HandleOf(h.Service, h.Implementation).IsDefined(typeof(AbstractAspectAttribute), inherit: true));

    /// <summary>Todos los manejadores de MediatR del ensamblado, decorados o no.</summary>
    internal static IEnumerable<(Type Service, Type Implementation)> Handlers(Assembly assembly) =>
        assembly.DefinedTypes
            .Where(t => t is { IsClass: true, IsAbstract: false, IsGenericTypeDefinition: false })
            .SelectMany(t => t.ImplementedInterfaces
                .Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IRequestHandler<,>))
                .Select(i => (i, t.AsType())));

    private static MethodInfo HandleOf(Type service, Type implementation) =>
        implementation.GetInterfaceMap(service).TargetMethods.Single();

    private static void Unregister(IServiceCollection services, Type service, Type implementation)
    {
        foreach (var descriptor in services.Where(d => !d.IsKeyedService && d.ServiceType == service && d.ImplementationType == implementation).ToList())
        {
            services.Remove(descriptor);
        }
    }
}
