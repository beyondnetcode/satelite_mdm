using FluentAssertions;
using Mdm.Application.Common;
using Mdm.Application.StateEvents;
using Mdm.Application.SuiteTenants;
using Mdm.Application.Test.Support;
using Mdm.Domain.Kernel;
using Moq;

namespace Mdm.Application.Test.StateEvents;

/// <summary>EV-01 (D-096): qué se admite, qué se rechaza antes de tocar el outbox y qué consta.</summary>
public sealed class RepublishStateTest : HandlerFixture
{
    private static readonly Guid Tenant = Guid.NewGuid();

    private readonly Mock<IStateRepublisher> _republisher = new();
    private readonly Mock<ISuiteTenantReadStore> _tenants = new();

    public RepublishStateTest()
    {
        _republisher.SetupGet(r => r.IsEnabled).Returns(true);
        _republisher.Setup(r => r.TryRepublishAsync(It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(7);
        _tenants.Setup(t => t.GetAsync(Tenant, It.IsAny<CancellationToken>())).ReturnsAsync(new SuiteTenantDto(Tenant, "ACME", "Acme"));
    }

    private Task<Result<RepublicationDto>> HandleAsync(string dataset, Guid? tenant = null) =>
        new RepublishStateCommandHandler(_republisher.Object, _tenants.Object, Audit, UnitOfWork.Object)
            .Handle(new RepublishStateCommand(dataset, tenant), CancellationToken.None);

    private void NothingWasWritten()
    {
        Appended.Should().BeEmpty();
        _republisher.Verify(r => r.TryRepublishAsync(It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Republica_las_ubicaciones_de_un_tenant_y_consta_quien_lo_pidio()
    {
        var done = (await HandleAsync(RepublishDatasets.Locations, Tenant)).Value;

        done.Should().Be(new RepublicationDto(done.Id, RepublishDatasets.Locations, Tenant, 7));
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.LocationsRepublishRequested, done.Id, Tenant, ActorName, null));
        _republisher.Verify(r => r.TryRepublishAsync(RepublishDatasets.Locations, Tenant, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Los_servicios_tambien_se_republican_por_tenant()
    {
        (await HandleAsync(RepublishDatasets.Services, Tenant)).Value.Dataset.Should().Be(RepublishDatasets.Services);

        Appended.Should().ContainSingle().Which.Should().Match<AuditEntry>(a => a.Action == AuditActions.ServicesRepublishRequested && a.BranchId == Tenant);
        _republisher.Verify(r => r.TryRepublishAsync(RepublishDatasets.Services, Tenant, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Los_lugares_son_de_la_plataforma_y_no_llevan_tenant()
    {
        (await HandleAsync(RepublishDatasets.Places)).IsSuccess.Should().BeTrue();

        Appended.Should().ContainSingle().Which.Should().Match<AuditEntry>(a => a.Action == AuditActions.GeoPlacesRepublishRequested && a.BranchId == null);
    }

    [Fact]
    public async Task Sin_Kafka_no_se_escribe_nada_que_no_vaya_a_salir()
    {
        _republisher.SetupGet(r => r.IsEnabled).Returns(false);

        (await HandleAsync(RepublishDatasets.Places)).Error.Should().Be(ApplicationErrors.Events.NotConfigured);
        NothingWasWritten();
    }

    [Fact]
    public async Task Sin_usuario_o_con_un_tenant_que_no_existe_no_se_escribe_nada()
    {
        (await HandleAsync(RepublishDatasets.Locations, Guid.NewGuid())).Error.Should().Be(DomainErrors.SuiteTenant.NotFound);
        CurrentUser.SetupGet(u => u.ActorId).Returns((string?)null);
        (await HandleAsync(RepublishDatasets.Places)).Error.Should().Be(ApplicationErrors.UserRequired);
        NothingWasWritten();
    }

    [Fact]
    public async Task Con_otra_en_curso_se_rechaza()
    {
        _republisher.Setup(r => r.TryRepublishAsync(It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync((int?)null);

        (await HandleAsync(RepublishDatasets.Places)).Error.Should().Be(ApplicationErrors.Events.RepublishInProgress);
    }

    [Theory]
    [InlineData(null, false, ApplicationErrors.Events.DatasetInvalid)]
    [InlineData("places", false, ApplicationErrors.Events.DatasetInvalid)]
    [InlineData(RepublishDatasets.Places, true, ApplicationErrors.Events.TenantIdNotAllowed)]
    [InlineData(RepublishDatasets.Places, false, null)]
    [InlineData(RepublishDatasets.Locations, true, null)]
    [InlineData(RepublishDatasets.Locations, false, null)]
    [InlineData(RepublishDatasets.Services, true, null)]
    [InlineData(RepublishDatasets.Services, false, null)]
    public void Conjunto_y_tenant(string? dataset, bool withTenant, string? error) =>
        new RepublishStateCommandValidator().Validate(new RepublishStateCommand(dataset, withTenant ? Tenant : null))
            .Errors.Select(e => e.ErrorMessage).FirstOrDefault().Should().Be(error);
}
