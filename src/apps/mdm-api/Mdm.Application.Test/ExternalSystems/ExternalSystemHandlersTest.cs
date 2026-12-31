namespace Mdm.Application.Test.ExternalSystems;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.ExternalSystems;
using Mdm.Application.ExternalSystems.Abstractions;
using Mdm.Application.ExternalSystems.Commands;
using Mdm.Application.ExternalSystems.DTOs;
using Mdm.Application.ExternalSystems.Queries;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;

/// <summary>Escrituras y lecturas del catálogo de sistemas externos, con puertos simulados.</summary>
public sealed class ExternalSystemHandlersTest
{
    private static readonly ExternalSystemInput Sap = new(" SAP ")
    {
        Instances = [new ExternalSystemEntryInput("prd 100", "Producción")],
        ObjectTypes = [new ExternalSystemEntryInput("company", "Empresa") { AppliesTo = ["PARTY"] }],
    };

    private readonly Mock<IExternalSystemRepository> _systems = new();
    private readonly Mock<IUnitOfWork> _unitOfWork = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly ExternalSystemWriter _writer;

    public ExternalSystemHandlersTest()
    {
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        _user.SetupGet(u => u.ActorId).Returns("ana");
        _writer = new ExternalSystemWriter(_systems.Object, _unitOfWork.Object, new RequestAudit(_user.Object, trail.Object));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<ExternalSystemWritten>> RegisterAsync(ExternalSystemInput? data = null) =>
        new RegisterExternalSystemCommandHandler(_writer).Handle(new RegisterExternalSystemCommand("erp", data ?? Sap), Ct);

    private async Task<ExternalSystem> StoredAsync()
    {
        ExternalSystem? system = null;
        _systems.Setup(s => s.AddAsync(It.IsAny<ExternalSystem>(), It.IsAny<CancellationToken>())).Callback<ExternalSystem, CancellationToken>((added, _) => system = added);
        (await RegisterAsync()).Value.Code.Should().Be("ERP");
        _systems.Setup(s => s.GetAsync("ERP", It.IsAny<CancellationToken>())).ReturnsAsync(system);
        return system!;
    }

    [Fact]
    public async Task El_alta_normaliza_es_de_un_cliente_si_no_se_dice_y_deja_su_asiento()
    {
        var system = await StoredAsync();

        system.Data.Should().Match<ExternalSystemData>(d => d.Name == "SAP" && d.Origin == SystemOrigin.CUSTOMER && d.AcceptsReferences);
        system.Data.Instances.Should().Equal(new ExternalSystemInstance("PRD_100", "Producción", true));
        system.Data.ObjectTypes.Should().Equal(new ExternalSystemObjectType("COMPANY", "Empresa", true, ExternalObjectKinds.Party));
        _audit.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.ExternalSystemRegistered, system.ExternalSystemId, null, "ana", null));
    }

    [Fact]
    public async Task El_codigo_no_se_repite_ni_en_una_carrera_y_las_reglas_van_antes()
    {
        _unitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DuplicateKeyConflictException(DuplicateKeyConflictException.ExternalSystemCode));
        (await RegisterAsync()).Error.Should().Be(ExternalSystemErrors.CodeDuplicate);
        _unitOfWork.Reset();
        await StoredAsync();

        (await RegisterAsync()).Error.Should().Be(ExternalSystemErrors.CodeDuplicate);
        (await RegisterAsync(Sap with { ObjectTypes = null })).Error.Should().Be(ExternalSystemErrors.ObjectTypeRequired);
    }

    [Fact]
    public async Task Primero_la_existencia_despues_la_version_y_al_final_las_reglas()
    {
        await StoredAsync();
        var handler = new SetExternalSystemActiveCommandHandler(_writer);

        (await handler.Handle(new SetExternalSystemActiveCommand("OTRO", 9, true), Ct)).Error.Should().Be(ExternalSystemErrors.NotFound);
        (await handler.Handle(new SetExternalSystemActiveCommand("ERP", 9, true), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(new SetExternalSystemActiveCommand("ERP", 1, true), Ct)).Error.Should().Be(ExternalSystemErrors.AlreadyActive);
        _user.SetupGet(u => u.ActorId).Returns((string?)null);
        (await handler.Handle(new SetExternalSystemActiveCommand("ERP", 1, false), Ct)).Error.Should().Be(ApplicationErrors.UserRequired);
        (await RegisterAsync()).Error.Should().Be(ApplicationErrors.UserRequired);
        _systems.Verify(s => s.UpdateAsync(It.IsAny<ExternalSystem>(), It.IsAny<CancellationToken>()), Times.Never);
        _audit.Should().ContainSingle("solo la del alta");
    }

    [Fact]
    public async Task Un_cambio_sin_origen_ni_referencias_conserva_los_que_tenia()
    {
        var system = await StoredAsync();
        var change = new ChangeExternalSystemCommandHandler(_writer);

        (await change.Handle(new ChangeExternalSystemCommand("ERP", 1, Sap with { Origin = "GROUP", AcceptsReferences = false }), Ct)).Value.Version.Should().Be(2);
        (await change.Handle(new ChangeExternalSystemCommand("ERP", 2, Sap with { Name = "SAP S/4" }), Ct)).Value.Version.Should().Be(3);
        (await new SetExternalSystemActiveCommandHandler(_writer).Handle(new SetExternalSystemActiveCommand("ERP", 3, false) { Reason = "migrado" }, Ct)).IsSuccess.Should().BeTrue();

        system.Data.Should().Match<ExternalSystemData>(d => d.Name == "SAP S/4" && d.Origin == SystemOrigin.GROUP && !d.AcceptsReferences);
        _audit.Select(a => (a.Action, a.Reason)).Skip(1).Should().Equal(
            (AuditActions.ExternalSystemChanged, null), (AuditActions.ExternalSystemChanged, null), (AuditActions.ExternalSystemDeactivated, "migrado"));
    }

    public static TheoryData<ExternalSystemInput, string> InvalidInputs => new()
    {
        { Sap with { Name = " " }, DomainErrors.Validation.NameRequired },
        { Sap with { Origin = "EXTERNAL" }, ExternalSystemErrors.Validation.OriginInvalid },
        { Sap with { Instances = [null] }, ExternalSystemErrors.Validation.InstanceInvalid },
        { Sap with { ObjectTypes = [new ExternalSystemEntryInput("A", null)] }, ExternalSystemErrors.Validation.ObjectTypeInvalid },
    };

    [Theory]
    [MemberData(nameof(InvalidInputs), DisableDiscoveryEnumeration = true)]
    public void Cada_dato_con_mala_forma_tiene_su_codigo(ExternalSystemInput input, string error)
    {
        new RegisterExternalSystemCommandValidator().Validate(new RegisterExternalSystemCommand("ERP", input)).Errors.Select(e => e.ErrorMessage).Should().Equal(error);
        new ChangeExternalSystemCommandValidator().Validate(new ChangeExternalSystemCommand("ERP", 1, input)).Errors.Select(e => e.ErrorMessage).Should().Equal(error);
    }

    /// <summary>Son 422, y un 422 va después del 404 y del 412: el validador de la petición no los adelanta.</summary>
    [Fact]
    public void Un_codigo_mal_escrito_no_es_un_error_de_forma()
    {
        var input = Sap with { Instances = [new ExternalSystemEntryInput("-A", "x")] };

        new RegisterExternalSystemCommandValidator().Validate(new RegisterExternalSystemCommand("1", input)).IsValid.Should().BeTrue();
        new RegisterExternalSystemCommandValidator().Validate(new RegisterExternalSystemCommand(" ", Sap)).Errors.Single().ErrorMessage.Should().Be(DomainErrors.Validation.CodeRequired);
        new SetExternalSystemActiveCommandValidator().Validate(new SetExternalSystemActiveCommand("ERP", 0, true)).IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task Las_lecturas_dan_la_lista_y_404_si_no_existe()
    {
        var store = new Mock<IExternalSystemReadStore>();
        var row = new ExternalSystemDto(Guid.NewGuid(), "ERP", "SAP", null) { Origin = "GROUP", CreatedAt = DateTimeOffset.UnixEpoch, CreatedBy = "ana" };
        store.Setup(s => s.ListAsync(true, It.IsAny<CancellationToken>())).ReturnsAsync([row]);
        store.Setup(s => s.GetAsync("ERP", It.IsAny<CancellationToken>())).ReturnsAsync(row);

        (await new ListExternalSystemsQueryHandler(store.Object).Handle(new ListExternalSystemsQuery(true), Ct)).Value.Should().Equal(row);
        (await new GetExternalSystemQueryHandler(store.Object).Handle(new GetExternalSystemQuery("ERP"), Ct)).Value.Should().Be(row);
        (await new GetExternalSystemQueryHandler(store.Object).Handle(new GetExternalSystemQuery("erp"), Ct)).Error.Should().Be(ExternalSystemErrors.NotFound);
    }
}
