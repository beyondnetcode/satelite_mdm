namespace Mdm.Application.Test.BusinessUnits;

using Moq;
using Mdm.Application.BusinessUnits;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Test.Support;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>Lecturas y escrituras del catálogo de unidades de negocio, con puertos simulados.</summary>
public sealed class BusinessUnitHandlersTest : HandlerFixture
{
    private readonly Mock<IBusinessUnitRepository> _units = new();
    private readonly BusinessUnitWriter _writer;

    public BusinessUnitHandlersTest() => _writer = new BusinessUnitWriter(_units.Object, UnitOfWork.Object, Audit);

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<BusinessUnitWritten>> RegisterAsync() =>
        new RegisterBusinessUnitCommandHandler(_writer).Handle(new RegisterBusinessUnitCommand("depot", new BusinessUnitInput("Depósito", null)), Ct);

    private Task<Result<BusinessUnitWritten>> ChangeAsync(long version = 1) =>
        new ChangeBusinessUnitCommandHandler(_writer).Handle(new ChangeBusinessUnitCommand("DEPOT", version, new BusinessUnitInput("Depósitos", " ")), Ct);

    private Task<Result<BusinessUnitWritten>> SwitchAsync(bool active, long version) =>
        new SetBusinessUnitActiveCommandHandler(_writer).Handle(new SetBusinessUnitActiveCommand("DEPOT", version, active), Ct);

    private void Stored()
    {
        var data = new BusinessUnitData(Name.Create("Depósito"), UnitDescription.Create(null));
        var unit = BusinessUnit.Register(BusinessUnitCode.Create("DEPOT"), data, ActorId.Create("carga-inicial")).Value;
        _units.Setup(u => u.GetAsync("DEPOT", It.IsAny<CancellationToken>())).ReturnsAsync(unit);
    }

    [Fact]
    public async Task Cada_escritura_deja_su_asiento()
    {
        (await RegisterAsync()).Value.Should().Be(new BusinessUnitWritten("DEPOT", 1));
        Stored();
        (await ChangeAsync()).Value.Version.Should().Be(2);
        (await SwitchAsync(active: false, version: 2)).Value.Version.Should().Be(3);
        (await SwitchAsync(active: true, version: 3)).Value.Version.Should().Be(4);

        Appended.Select(a => a.Action).Should().Equal(
            AuditActions.BusinessUnitRegistered, AuditActions.BusinessUnitChanged, AuditActions.BusinessUnitDeactivated, AuditActions.BusinessUnitActivated);
        Appended.Should().OnlyContain(a => a.ActorId == ActorName);
    }

    [Fact]
    public async Task El_codigo_no_se_repite_ni_en_una_carrera()
    {
        SaveThrows(new DuplicateKeyConflictException(DuplicateKeyConflictException.BusinessUnitCode));
        (await RegisterAsync()).Error.Should().Be(BusinessUnitErrors.CodeDuplicate);

        Stored();
        (await RegisterAsync()).Error.Should().Be(BusinessUnitErrors.CodeDuplicate);
    }

    [Fact]
    public async Task Un_cambio_dice_primero_que_no_existe_y_despues_la_version()
    {
        (await ChangeAsync(9)).Error.Should().Be(BusinessUnitErrors.NotFound);
        Stored();
        (await ChangeAsync(9)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        Appended.Should().BeEmpty();
    }

    [Fact]
    public async Task La_version_del_catalogo_cuenta_tambien_las_que_el_filtro_deja_fuera()
    {
        static BusinessUnitDto Unit(string code, bool isActive, long version) => new(code, code, null, isActive, version) { CreatedAt = DateTimeOffset.UnixEpoch, CreatedBy = "x" };
        var store = new Mock<IBusinessUnitReadStore>();
        store.Setup(s => s.ListAsync(It.IsAny<CancellationToken>())).ReturnsAsync([Unit("A", true, 2), Unit("B", false, 5)]);
        var handler = new ListBusinessUnitsQueryHandler(store.Object);

        var active = (await handler.Handle(new ListBusinessUnitsQuery(), Ct)).Value;
        (active.Items.Single().Code, active.CatalogVersion).Should().Be(("A", 7L));
        (await handler.Handle(new ListBusinessUnitsQuery(true), Ct)).Value.Items.Should().HaveCount(2);
    }
}
