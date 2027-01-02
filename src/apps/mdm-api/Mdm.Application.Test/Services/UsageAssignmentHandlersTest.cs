namespace Mdm.Application.Test.Services;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Services;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.Commands;
using Mdm.Application.Services.DTOs;
using Mdm.Application.Services.Queries;
using Mdm.Application.Test.Support;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;

/// <summary>Asociar un uso con una empresa y una unidad, terminarlo y leerlo (S-25 a S-28, D-120), con puertos simulados.</summary>
public sealed class UsageAssignmentHandlersTest : HandlerFixture
{
    private static readonly Guid Company = Guid.NewGuid();

    private readonly Mock<IServiceRepository> _services = new();
    private readonly Mock<IUsageAssignmentReadStore> _store = new();
    private readonly BusinessClock _clock = new(TimeProvider.System);
    private readonly ServiceWriter _writer;
    private readonly UsageAssignment _existing;
    private readonly Service _service;

    public UsageAssignmentHandlersTest()
    {
        _writer = new ServiceWriter(_services.Object, new Mock<IServiceApprovalAccess>().Object, UnitOfWork.Object, Audit, _clock);
        _existing = new UsageAssignment(
            Guid.NewGuid(), new CompanyUnit(Company, "TRANSPORT"), AssignmentStatus.Active, new Validity(_clock.Today.AddDays(-3), _clock.Today.AddDays(3)))
        {
            CreatedAt = DateTimeOffset.UtcNow,
            CreatedBy = "bruno",
        };
        _service = Service.Load(new ServiceSnapshot(Guid.NewGuid(), "DIST-Z5", new ServiceData("Distribución", "TRANSPORT", "DAY"), ServiceStatus.Draft)
        {
            Audit = BeyondNetCode.Shell.Ddd.ValueObjects.Audit.AuditValueObject.Create("ana").GetValue(),
            Version = 3,
            Usages = [new ServiceUsage(UsageKind.SALE, UsageStatus.Open, null, false) { Assignments = [_existing] }],
        });
        _services.Setup(s => s.GetAsync(_service.ServiceId, It.IsAny<CancellationToken>())).ReturnsAsync(_service);
        _services.Setup(s => s.HoldTaxCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new Mock<IAsyncDisposable>().Object);
        _services.Setup(s => s.GetCatalogsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new ServiceCatalogs());
        _services.Setup(s => s.GetCompanyUnitAsync(It.IsAny<CompanyUnit>(), It.IsAny<(DateOnly, DateOnly)>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new CompanyUnitFacts(true, true, true));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<ServiceWritten>> AddAsync(AddUsageAssignmentCommand command) => new AddUsageAssignmentCommandHandler(_writer).Handle(command, Ct);

    private Task<Result<ServiceWritten>> EndAsync(EndUsageAssignmentCommand command) => new EndUsageAssignmentCommandHandler(_writer).Handle(command, Ct);

    private AddUsageAssignmentCommand Add(DateOnly? from = null) => new(_service.ServiceId, 3, UsageKind.SALE, new UsageAssignmentInput(Company, " DEPOT ", from, null));

    private EndUsageAssignmentCommand End(DateOnly? validTo = null) =>
        new(_service.ServiceId, 3, new AssignmentRef(UsageKind.SALE, _existing.Id)) { ValidTo = validTo, Reason = " Se vendió " };

    [Theory]
    [InlineData(null)]
    [InlineData(10)]
    public async Task Asociar_pregunta_a_Socios_por_el_dia_en_que_empieza_y_deja_su_asiento(int? offset)
    {
        DateOnly? from = offset is { } days ? _clock.Today.AddDays(days) : null;

        var written = (await AddAsync(Add(from))).Value;

        written.Version.Should().Be(4);
        _services.Verify(s => s.GetCompanyUnitAsync(new CompanyUnit(Company, "DEPOT"), new ValueTuple<DateOnly, DateOnly>(from ?? _clock.Today, _clock.Today), It.IsAny<CancellationToken>()));
        Appended.Should().Equal(new AuditEntry(AuditActions.ServiceUsageAssigned, _service.ServiceId, written.Id, ActorName, null));
    }

    [Fact]
    public async Task Cada_error_sale_en_su_orden_y_no_guarda_nada()
    {
        _services.Setup(s => s.GetCompanyUnitAsync(It.IsAny<CompanyUnit>(), It.IsAny<(DateOnly, DateOnly)>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(CompanyUnitFacts.Unknown);

        (await AddAsync(Add() with { Kind = UsageKind.PURCHASE, ExpectedVersion = 9 })).Error.Should().Be(ServiceErrors.NotFound);
        (await AddAsync(Add() with { ExpectedVersion = 9 })).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await AddAsync(Add())).Error.Should().Be(ServiceErrors.AssignmentPartyUnknown);
        (await EndAsync(End() with { ExpectedVersion = 9, Target = new AssignmentRef(UsageKind.SALE, Guid.NewGuid()) })).Error.Should().Be(ServiceErrors.NotFound);
        (await EndAsync(End(_clock.Today.AddDays(9)) with { ExpectedVersion = 9 })).Error.Should().Be(PartyErrors.Validation.ValidToAfterCurrentValidTo);
        (await EndAsync(End() with { ExpectedVersion = 9 })).Error.Should().Be(ApplicationErrors.VersionMismatch);

        Appended.Should().BeEmpty();
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Terminarla_sin_fecha_es_hoy_y_deja_el_motivo()
    {
        (await EndAsync(End())).Value.Should().Be(new ServiceWritten(_existing.Id, 4));

        var ended = _service.FindUsage(UsageKind.SALE)!.Assignments.Single();
        (ended.Status, ended.Validity.To, ended.Closure!.Reason).Should().Be((AssignmentStatus.Ended, _clock.Today, "Se vendió"));
        Appended.Should().Equal(new AuditEntry(AuditActions.ServiceUsageAssignmentEnded, _service.ServiceId, _existing.Id, ActorName, "Se vendió"));
    }

    private UsageAssignmentDto Dto(AssignmentDisplay display) => new(Guid.NewGuid(), _service.ServiceId, 3, "SALE")
    {
        PartyId = Company,
        PartyCode = "UNILOG",
        BusinessUnitCode = "DEPOT",
        Status = "Active",
        DisplayStatus = display.ToString(),
        CreatedBy = "ana",
    };

    [Theory]
    [InlineData(null, 4)]
    [InlineData("current", 1)]
    [InlineData("history", 2)]
    public async Task La_lista_de_un_uso_filtra_por_su_estado_derivado(string? status, int expected)
    {
        _store.Setup(s => s.ListAsync(It.IsAny<(Guid, UsageKind)>(), It.IsAny<AssignmentDay>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync([.. Enum.GetValues<AssignmentDisplay>().Select(Dto)]);
        var handler = new ListUsageAssignmentsQueryHandler(_store.Object, _clock);

        (await handler.Handle(new ListUsageAssignmentsQuery(_service.ServiceId, UsageKind.SALE, status), Ct)).Value.Should().HaveCount(expected);
        (await handler.Handle(new ListUsageAssignmentsQuery(_service.ServiceId, UsageKind.SALE, "otro"), Ct)).Error.Should().Be(ApplicationErrors.Validation.StatusInvalid);
    }

    [Fact]
    public async Task La_consulta_transversal_pide_empresa_o_unidad_y_su_cursor_solo_vale_con_los_mismos_filtros()
    {
        var position = new UsageAssignmentPosition("DIST-Z5", "SALE", Guid.NewGuid());
        _store.Setup(s => s.SearchAsync(It.IsAny<UsageAssignmentFilter>(), It.IsAny<UsageAssignmentWindow>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new UsageAssignmentRows([new UsageAssignmentSearchDto(Dto(AssignmentDisplay.Current), "DIST-Z5", "Active")], position));
        var handler = new SearchUsageAssignmentsQueryHandler(_store.Object, _clock);
        var query = new SearchUsageAssignmentsQuery { PartyId = Company, UsageKind = "SALE", Limit = 1 };
        async Task<string> ErrorAsync(SearchUsageAssignmentsQuery bad) => (await handler.Handle(bad, Ct)).Error;

        var page = (await handler.Handle(query, Ct)).Value;
        (page.HasMore, page.Items.Single().ServiceCode).Should().Be((true, "DIST-Z5"));
        await handler.Handle(query with { Cursor = page.NextCursor }, Ct);

        _store.Verify(s => s.SearchAsync(It.Is<UsageAssignmentFilter>(f => Equals(f.Kind, UsageKind.SALE)), new UsageAssignmentWindow(1, position), It.IsAny<CancellationToken>()));
        (await ErrorAsync(query with { Cursor = page.NextCursor, UsageKind = "PURCHASE" })).Should().Be(PartyListErrors.CursorInvalid);
        (await ErrorAsync(new SearchUsageAssignmentsQuery { UsageKind = "SALE" })).Should().Be(PartyListErrors.FilterRequired);
        (await ErrorAsync(query with { Status = "otro" })).Should().Be(ApplicationErrors.Validation.StatusInvalid);
        (await ErrorAsync(query with { UsageKind = "RENT" })).Should().Be(ServiceErrors.Validation.UsageKindInvalid);
        (await ErrorAsync(query with { Limit = 201 })).Should().Be(PartyListErrors.LimitOutOfRange);
    }

    [Fact]
    public void La_forma_se_comprueba_antes_de_leer_la_base()
    {
        var validator = new AddUsageAssignmentCommandValidator(_clock);
        string ErrorOf(UsageAssignmentInput input) => validator.Validate(Add() with { Assignment = input }).Errors[0].ErrorMessage;

        validator.Validate(Add()).IsValid.Should().BeTrue();
        ErrorOf(new UsageAssignmentInput(null, "DEPOT", null, null)).Should().Be(ServiceErrors.Validation.PartyIdRequired);
        ErrorOf(new UsageAssignmentInput(Company, " ", null, null)).Should().Be(PartyBusinessUnitErrors.Validation.BusinessUnitCodeRequired);
        ErrorOf(new UsageAssignmentInput(Company, "DEPOT", null, _clock.Today.AddDays(-1))).Should().Be(DomainErrors.Validation.ValidToBeforeValidFrom);
        new EndUsageAssignmentCommandValidator().Validate(End() with { Reason = new string('x', 501) }).IsValid.Should().BeFalse();
    }
}
