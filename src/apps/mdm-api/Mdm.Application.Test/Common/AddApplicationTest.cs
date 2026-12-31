namespace Mdm.Application.Test.Common;

using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Parties;
using Mdm.Application.Parties.Commands;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

public sealed class AddApplicationTest
{
    private static ServiceProvider Provider()
    {
        var currentUser = new Mock<ICurrentUser>();
        currentUser.SetupGet(u => u.ActorId).Returns("usuario-001");
        var parties = new Mock<IPartyRepository>();
        parties.Setup(p => p.GetCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new PartyCatalogs(
            new Dictionary<string, IdentifierScheme>
            {
                ["PE-RUC"] = new("PE-RUC", "PE") { MinLength = 11, MaxLength = 11, IsFiscal = true, IsActive = true, AllowedTypes = new HashSet<PartyType> { PartyType.ORGANIZATION } },
            },
            new Dictionary<string, RoleType>()) { Countries = new HashSet<string> { "PE" } });
        parties.Setup(p => p.CurrentCompaniesAsync(It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateOnly>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new HashSet<Guid>());
        var services = new ServiceCollection();
        services.AddSingleton(parties.Object);
        services.AddSingleton(new Mock<IAddressReadStore>().Object);
        services.AddSingleton(new Mock<IUnitOfWork>().Object);
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton(currentUser.Object);
        services.AddSingleton(new Mock<ITenantTimeZoneReader>().Object);
        services.AddSingleton(new Mock<IAuditTrail>().Object);
        services.AddApplication();
        return services.BuildServiceProvider(validateScopes: true);
    }

    private static async Task<Result<PartyWritten>> RegisterAsync(string code)
    {
        await using var provider = Provider();
        await using var scope = provider.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<ISender>().Send(
            new RegisterPartyCommand("ORGANIZATION", code, "Acme S.A.", new IdentifierInput("PE", "PE-RUC", "20100412447")), TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task Comando_invalido_cortocircuita_en_el_pipeline_con_codigo_de_validacion()
    {
        var result = await RegisterAsync("");

        result.IsFailure.Should().BeTrue();
        result.Error.Should().Be(DomainErrors.Validation.CodeRequired);
    }

    [Fact]
    public async Task Comando_valido_llega_al_handler_registrado()
    {
        var result = await RegisterAsync("LIMA");

        result.IsSuccess.Should().BeTrue(result.IsFailure ? result.Error : null);
        result.Value.Version.Should().Be(1);
    }
}
