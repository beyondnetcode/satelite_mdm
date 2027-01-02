namespace Mdm.Application.Test.Services;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Services;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.Commands;
using Mdm.Application.Test.Support;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;

/// <summary>Escrituras de los servicios (S-02 a S-20), con puertos simulados: el orden de los errores, el asiento y cuándo no se guarda nada.</summary>
public sealed class ServiceHandlersTest : HandlerFixture
{
    private static readonly DateOnly Start = new(2026, 1, 1);

    private static readonly ServiceCatalogs Catalogs = new()
    {
        Categories = new Dictionary<string, bool> { ["TRANSPORT"] = true },
        Units = new Dictionary<string, bool> { ["DAY"] = true, ["KG"] = true },
        RoleTypes = new Dictionary<string, bool> { ["CARRIER"] = true },
        Affectations = new Dictionary<string, TaxCode> { ["PE-10"] = new("PE", true) },
    };

    private readonly Mock<IServiceRepository> _services = new();
    private readonly Mock<IAsyncDisposable> _held = new();
    private readonly Mock<IServiceApprovalAccess> _access = new();
    private readonly BusinessClock _clock = new(TimeProvider.System);
    private readonly ServiceWriter _writer;

    public ServiceHandlersTest()
    {
        _writer = new ServiceWriter(_services.Object, _access.Object, UnitOfWork.Object, Audit, _clock);
        _services.Setup(s => s.HoldCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(_held.Object);
        _services.Setup(s => s.GetCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(Catalogs);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static ServiceInput Input(string name = "Distribución") =>
        new(name, "TRANSPORT", "DAY") { ValidFrom = Start, IsIntegratedLogisticsService = false };

    private static DraftServiceCommand Draft() => new(" dist z5 ", Input())
    {
        Usages = [new UsageInput("SALE") { TaxTreatments = [new TaxTreatmentInput("PE", "PE-10") { ValidFrom = Start }] }],
    };

    /// <summary>Uno de otra persona, recién leído; activo, si se pide.</summary>
    private Service Stored(bool active = false)
    {
        var treatment = new TaxTreatment(Guid.NewGuid(), new TreatmentData("PE", "PE-10", null, new Validity(Start, null)));
        var service = Service.Load(new ServiceSnapshot(
            Guid.NewGuid(), "DIST-Z5", new ServiceData("Distribución", "TRANSPORT", "DAY") { ValidFrom = Start }, active ? ServiceStatus.Active : ServiceStatus.Draft)
        {
            Audit = AuditValueObjectOf("otra-persona"),
            Version = 3,
            Usages = [new ServiceUsage(UsageKind.SALE, UsageStatus.Open, null, active) { Treatments = [treatment] }],
            Activation = active ? new FirstActivation(DateTimeOffset.UtcNow, "quien-aprueba", "otra-persona") : null,
        });
        _services.Setup(s => s.GetAsync(service.ServiceId, It.IsAny<CancellationToken>())).ReturnsAsync(service);
        return service;
    }

    private static BeyondNetCode.Shell.Ddd.ValueObjects.Audit.AuditProps AuditValueObjectOf(string actor) =>
        BeyondNetCode.Shell.Ddd.ValueObjects.Audit.AuditValueObject.Create(actor).GetValue();

    private Task<Result<ServiceWritten>> ChangeAsync(Service service, ServiceInput data, long version = 3) =>
        new ChangeServiceCommandHandler(_writer).Handle(new ChangeServiceCommand(service.ServiceId, version, data), Ct);

    private Task<Result<ServiceWritten>> StepAsync(Service service, ServiceTransition transition, string? reason = null) =>
        new ChangeServiceStatusCommandHandler(_writer).Handle(
            new ChangeServiceStatusCommand(service.ServiceId, service.Version, transition) { Reason = reason }, Ct);

    private void ShouldNotSave()
    {
        Appended.Should().BeEmpty();
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task El_alta_deja_el_borrador_con_su_uso_y_su_asiento()
    {
        Service? added = null;
        _services.Setup(s => s.AddAsync(It.IsAny<Service>(), It.IsAny<CancellationToken>())).Callback<Service, CancellationToken>((s, _) => added = s);

        var written = (await new DraftServiceCommandHandler(_writer).Handle(Draft(), Ct)).Value;

        written.Should().Be(new ServiceWritten(added!.ServiceId, 3));
        (added.Code.GetValue(), added.Status, added.Usages.Count).Should().Be(("DIST-Z5", ServiceStatus.Draft, 1));
        Appended.Should().Equal(new AuditEntry(AuditActions.ServiceDrafted, added.ServiceId, null, ActorName, null));
    }

    /// <summary>INV-SRV-05: entre leer un código tributario y guardar el servicio que lo usa, nadie lo desactiva (D-119).</summary>
    [Fact]
    public async Task Los_codigos_tributarios_quedan_retenidos_desde_que_se_leen_hasta_guardar()
    {
        var steps = new List<string>();
        _services.Setup(s => s.HoldCatalogsAsync(It.IsAny<CancellationToken>())).Callback(() => steps.Add("retener")).ReturnsAsync(_held.Object);
        _services.Setup(s => s.GetCatalogsAsync(It.IsAny<CancellationToken>())).Callback(() => steps.Add("leer")).ReturnsAsync(Catalogs);
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => steps.Add("guardar")).Returns(Task.CompletedTask);
        _held.Setup(h => h.DisposeAsync()).Callback(() => steps.Add("soltar"));

        await new DraftServiceCommandHandler(_writer).Handle(Draft(), Ct);
        await ChangeAsync(Stored(), Input("Otro nombre"));
        await ChangeAsync(Stored(), Input() with { CategoryCode = "NO" });

        steps.Should().Equal("retener", "leer", "guardar", "soltar", "retener", "leer", "guardar", "soltar", "retener", "leer", "soltar");
    }

    [Fact]
    public async Task El_codigo_no_se_repite_ni_en_una_carrera()
    {
        SaveThrows(new DuplicateKeyConflictException(DuplicateKeyConflictException.ServiceCode));
        (await new DraftServiceCommandHandler(_writer).Handle(Draft(), Ct)).Error.Should().Be(ServiceErrors.CodeNotUnique);

        _services.Setup(s => s.CodeExistsAsync(It.IsAny<ServiceCode>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await new DraftServiceCommandHandler(_writer).Handle(Draft(), Ct)).Error.Should().Be(ServiceErrors.CodeNotUnique);
    }

    [Fact]
    public async Task Un_cambio_dice_que_no_existe_despues_el_permiso_despues_la_version_y_despues_la_regla()
    {
        var service = Stored(active: true);
        var approverOnly = Input() with { IsIntegratedLogisticsService = true, CategoryCode = "NO" };

        (await new ChangeServiceCommandHandler(_writer).Handle(new ChangeServiceCommand(Guid.NewGuid(), 9, approverOnly), Ct)).Error.Should().Be(ServiceErrors.NotFound);
        (await ChangeAsync(service, approverOnly, version: 9)).Error.Should().Be(ServiceErrors.ApproverRequired);
        _access.Setup(a => a.CanApproveAsync()).ReturnsAsync(true);
        (await ChangeAsync(service, approverOnly, version: 9)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await ChangeAsync(service, approverOnly)).Error.Should().Be(ServiceErrors.CategoryUnknown);
        (await ChangeAsync(service, Input() with { UnitOfMeasureCode = "KG" })).Error.Should().Be(ServiceErrors.UnitLocked);
        ShouldNotSave();

        (await ChangeAsync(service, Input("Otro nombre"))).Value.Should().Be(new ServiceWritten(service.ServiceId, 4));
        Appended.Should().ContainSingle().Which.Action.Should().Be(AuditActions.ServiceChanged);
    }

    [Fact]
    public async Task Cambiarlo_por_lo_mismo_no_guarda_ni_deja_asiento()
    {
        var service = Stored();

        (await ChangeAsync(service, Input())).Value.Version.Should().Be(3);

        ShouldNotSave();
    }

    [Fact]
    public async Task Cada_paso_de_su_vida_deja_su_asiento_con_su_motivo()
    {
        var service = Stored(active: true);

        (await StepAsync(service, ServiceTransition.Block, " Revisión ")).IsSuccess.Should().BeTrue();
        (await StepAsync(service, ServiceTransition.Unblock)).IsSuccess.Should().BeTrue();
        (await StepAsync(service, ServiceTransition.Discontinue, "Fin")).IsSuccess.Should().BeTrue();
        (await StepAsync(Stored(), ServiceTransition.Discard)).IsSuccess.Should().BeTrue();

        Appended.Select(a => (a.Action, a.Reason)).Should().Equal(
            (AuditActions.ServiceBlocked, "Revisión"), (AuditActions.ServiceUnblocked, null), (AuditActions.ServiceDiscontinued, "Fin"), (AuditActions.ServiceDiscarded, null));
    }

    [Fact]
    public async Task La_activacion_la_pide_uno_y_la_decide_otro()
    {
        var service = Stored();
        Task<Result<ServiceWritten>> ActivateAsync(bool approve, string? comment = null) => new ActivateServiceCommandHandler(_writer).Handle(
            new ActivateServiceCommand(service.ServiceId, service.Version, approve) { Comment = comment }, Ct);
        Task<Result<ServiceWritten>> RejectAsync() => new RejectServiceActivationCommandHandler(_writer).Handle(
            new RejectServiceActivationCommand(service.ServiceId, service.Version, " No procede "), Ct);

        (await ActivateAsync(approve: false, " Listo ")).Value.Version.Should().Be(4);
        service.Request!.Comment.Should().Be("Listo");
        (await ActivateAsync(approve: true)).Error.Should().Be(ServiceErrors.SelfApproval);
        (await RejectAsync()).Error.Should().Be(ServiceErrors.SelfApproval);

        CurrentUser.SetupGet(u => u.ActorId).Returns("usuario-002");
        (await RejectAsync()).IsSuccess.Should().BeTrue();
        (await ActivateAsync(approve: false)).IsSuccess.Should().BeTrue();
        CurrentUser.SetupGet(u => u.ActorId).Returns("usuario-003");
        (await ActivateAsync(approve: true)).IsSuccess.Should().BeTrue();

        service.Status.Should().Be(ServiceStatus.Active);
        Appended.Select(a => a.Action).Should().Equal(
            AuditActions.ServiceActivationRequested, AuditActions.ServiceActivationRejected, AuditActions.ServiceActivationRequested, AuditActions.ServiceActivated);
    }

    [Fact]
    public async Task A_quien_edito_el_borrador_se_le_niega_decidir_antes_de_mirar_la_version()
    {
        var treatment = new TaxTreatment(Guid.NewGuid(), new TreatmentData("PE", "PE-10", null, new Validity(Start, null)));
        var service = Service.Load(new ServiceSnapshot(
            Guid.NewGuid(), "DIST-Z5", new ServiceData("Distribución", "TRANSPORT", "DAY") { ValidFrom = Start }, ServiceStatus.Draft)
        {
            Audit = AuditValueObjectOf("otra-persona"),
            Version = 3,
            Usages = [new ServiceUsage(UsageKind.SALE, UsageStatus.Open, null, false) { Treatments = [treatment] }],
            Request = new ActivationRequest("quien-pide", DateTimeOffset.UtcNow, null),
            DraftEditors = [ActorName],
        });
        _services.Setup(s => s.GetAsync(service.ServiceId, It.IsAny<CancellationToken>())).ReturnsAsync(service);

        (await new ActivateServiceCommandHandler(_writer).Handle(new ActivateServiceCommand(service.ServiceId, 99, Approve: true), Ct)).Error.Should().Be(ServiceErrors.SelfApproval);
        (await new RejectServiceActivationCommandHandler(_writer).Handle(new RejectServiceActivationCommand(service.ServiceId, 99, "No"), Ct)).Error.Should().Be(ServiceErrors.SelfApproval);
        ShouldNotSave();
    }

    [Fact]
    public async Task Lo_que_falta_para_activarlo_sale_con_el_error()
    {
        var service = Stored();
        _services.Setup(s => s.GetCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(Catalogs with { Categories = new Dictionary<string, bool>() });

        var failed = await new ActivateServiceCommandHandler(_writer).Handle(new ActivateServiceCommand(service.ServiceId, 3, Approve: false), Ct);

        failed.Error.Should().Be(ServiceErrors.RequirementsUnmet);
        failed.Details.Select(d => d.Key).Should().Equal("unmetRequirements", "usageKinds");
        ShouldNotSave();
    }

    [Fact]
    public async Task Los_usos_se_anaden_cambian_bloquean_y_retiran()
    {
        var service = Stored();
        Task<Result<ServiceWritten>> StatusAsync(UsageKind kind, UsageTransition transition) => new ChangeServiceUsageStatusCommandHandler(_writer).Handle(
            new ChangeServiceUsageStatusCommand(service.ServiceId, service.Version, kind, transition), Ct);
        Task<Result<ServiceWritten>> RoleAsync(string role) => new ChangeServiceUsageCommandHandler(_writer).Handle(
            new ChangeServiceUsageCommand(service.ServiceId, service.Version, UsageKind.PURCHASE, role), Ct);

        (await RoleAsync("CARRIER")).Error.Should().Be(ServiceErrors.NotFound);
        (await new AddServiceUsageCommandHandler(_writer).Handle(new AddServiceUsageCommand(service.ServiceId, 3, new UsageInput("PURCHASE")), Ct)).Value.Version.Should().Be(4);
        (await RoleAsync("CARRIER")).IsSuccess.Should().BeTrue();
        (await StatusAsync(UsageKind.PURCHASE, UsageTransition.Block)).IsSuccess.Should().BeTrue();
        (await StatusAsync(UsageKind.PURCHASE, UsageTransition.Unblock)).IsSuccess.Should().BeTrue();
        (await StatusAsync(UsageKind.PURCHASE, UsageTransition.Remove)).IsSuccess.Should().BeTrue();

        Appended.Select(a => a.Action).Should().Equal(
            AuditActions.ServiceUsageEnabled, AuditActions.ServiceUsageChanged, AuditActions.ServiceUsageBlocked, AuditActions.ServiceUsageUnblocked, AuditActions.ServiceUsageRemoved);
    }

    [Fact]
    public async Task Un_tratamiento_se_anade_se_vence_y_se_borra_y_su_asiento_dice_cual()
    {
        var service = Stored();
        var first = new TreatmentRef(UsageKind.SALE, service.Usages[0].Treatments[0].Id);
        Task<Result<ServiceWritten>> EndAsync(DateOnly? validTo) => new EndTaxTreatmentCommandHandler(_writer).Handle(
            new EndTaxTreatmentCommand(service.ServiceId, service.Version, first) { ValidTo = validTo }, Ct);

        (await EndAsync(Start.AddDays(-1))).Error.Should().Be(DomainErrors.Validation.ValidToBeforeValidFrom);
        (await EndAsync(new DateOnly(2026, 1, 31))).Value.Id.Should().Be(first.TreatmentId);
        var added = (await new AddTaxTreatmentCommandHandler(_writer).Handle(
            new AddTaxTreatmentCommand(service.ServiceId, service.Version, UsageKind.SALE, new TaxTreatmentInput("PE", "PE-10") { ValidFrom = new DateOnly(2026, 2, 1) }), Ct)).Value;
        (await new RemoveTaxTreatmentCommandHandler(_writer).Handle(
            new RemoveTaxTreatmentCommand(service.ServiceId, service.Version, new TreatmentRef(UsageKind.SALE, added.Id)), Ct)).IsSuccess.Should().BeTrue();
        (await new RemoveTaxTreatmentCommandHandler(_writer).Handle(
            new RemoveTaxTreatmentCommand(service.ServiceId, 99, new TreatmentRef(UsageKind.SALE, added.Id)), Ct)).Error.Should().Be(ServiceErrors.NotFound);

        Appended.Should().Equal(
            new AuditEntry(AuditActions.ServiceTaxTreatmentEnded, service.ServiceId, first.TreatmentId, ActorName, null),
            new AuditEntry(AuditActions.ServiceTaxTreatmentAdded, service.ServiceId, added.Id, ActorName, null),
            new AuditEntry(AuditActions.ServiceTaxTreatmentRemoved, service.ServiceId, added.Id, ActorName, null));
    }

    [Fact]
    public async Task Sin_usuario_no_se_lee_ni_se_guarda()
    {
        var service = Stored();
        CurrentUser.SetupGet(u => u.ActorId).Returns((string?)null);

        (await ChangeAsync(service, Input("Otro"))).IsFailure.Should().BeTrue();
        (await new DraftServiceCommandHandler(_writer).Handle(Draft(), Ct)).IsFailure.Should().BeTrue();

        _services.Verify(s => s.GetAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
        ShouldNotSave();
    }

    [Fact]
    public void La_forma_se_rechaza_antes_de_llegar_al_caso_de_uso()
    {
        string[] Errors(FluentValidation.Results.ValidationResult r) => [.. r.Errors.Select(e => e.ErrorMessage)];
        var draft = new DraftServiceCommandValidator(_clock);
        var id = Guid.NewGuid();

        draft.Validate(Draft()).IsValid.Should().BeTrue();
        Errors(draft.Validate(new DraftServiceCommand(null, Input()))).Should().Contain([DomainErrors.Validation.CodeRequired, ServiceErrors.Validation.UsagesCount]);
        Errors(draft.Validate(Draft() with { Usages = [new UsageInput("RENT")] })).Should().Equal(ServiceErrors.Validation.UsageKindInvalid);
        Errors(draft.Validate(Draft() with { Usages = [new UsageInput("SALE") { TaxTreatments = [new TaxTreatmentInput("PE", null)] }] }))
            .Should().Equal(ServiceErrors.Validation.AffectationRequired);
        Errors(new ChangeServiceCommandValidator().Validate(new ChangeServiceCommand(id, 1, Input() with { IsIntegratedLogisticsService = null })))
            .Should().Equal(ServiceErrors.Validation.IntegratedRequired);
        Errors(new ChangeServiceStatusCommandValidator().Validate(new ChangeServiceStatusCommand(id, 1, ServiceTransition.Discontinue)))
            .Should().Equal(DomainErrors.Validation.ReasonRequired);
        Errors(new RejectServiceActivationCommandValidator().Validate(new RejectServiceActivationCommand(id, 1, " "))).Should().Equal(DomainErrors.Validation.ReasonRequired);
        Errors(new ActivateServiceCommandValidator().Validate(new ActivateServiceCommand(id, 1, false) { Comment = new string('x', 501) }))
            .Should().Equal(ServiceErrors.Validation.CommentTooLong);
    }
}
