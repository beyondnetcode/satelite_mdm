using FluentAssertions;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Mdm.Application;
using Mdm.Infrastructure.Aop;

namespace Mdm.Infrastructure.Test.Aop;

/// <summary>El cableado de los aspectos (D-087): ningún manejador se queda sin traza ni con dos registros.</summary>
public sealed class AopRegistrationTest
{
    [Fact]
    public void Todo_manejador_lleva_un_aspecto()
    {
        var all = AopRegistration.Handlers(ApplicationAssembly.Reference).Select(h => h.Implementation).ToList();
        var decorated = AopRegistration.DecoratedHandlers(ApplicationAssembly.Reference).Select(h => h.Implementation);

        all.Should().NotBeEmpty();
        all.Except(decorated).Should().BeEmpty("cada Handle lleva [LoggerAspect]");
    }

    [Fact]
    public void Cada_contrato_queda_con_un_solo_registro_y_es_el_proxy()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddApplication();
        var handlers = AopRegistration.DecoratedHandlers(ApplicationAssembly.Reference).ToList();
        handlers.Should().OnlyContain(h => services.Any(d => d.ServiceType == h.Service && d.ImplementationType == h.Implementation));

        services.AddMdmAop();

        foreach (var (service, implementation) in handlers)
        {
            var registered = services.Where(d => !d.IsKeyedService && d.ServiceType == service).ToList();
            registered.Should().ContainSingle(service.ToString());
            registered[0].ImplementationType.Should().NotBe(implementation, "MediatR debe recibir el proxy");
            registered[0].Lifetime.Should().Be(ServiceLifetime.Scoped);
        }

        services.Count(d => d.ServiceType.IsGenericType && d.ServiceType.GetGenericTypeDefinition() == typeof(IRequestHandler<,>))
            .Should().Be(handlers.Count);
    }
}
