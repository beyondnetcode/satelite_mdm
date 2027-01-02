namespace Mdm.Application.Test.Reference;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Reference;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Test.Support;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.ServiceCategories;

/// <summary>Escrituras de las categorías de servicio, con puertos simulados.</summary>
public sealed class ServiceCategoryHandlersTest : HandlerFixture
{
    private readonly Mock<IServiceCategoryRepository> _categories = new();
    private readonly Mock<IAsyncDisposable> _turn = new();
    private readonly List<string> _steps = [];
    private readonly ServiceCategoryWriter _writer;

    public ServiceCategoryHandlersTest()
    {
        _writer = new ServiceCategoryWriter(_categories.Object, UnitOfWork.Object, Audit);
        _categories.Setup(c => c.LockAsync(It.IsAny<CancellationToken>())).Callback(() => _steps.Add("retener")).ReturnsAsync(_turn.Object);
        _turn.Setup(t => t.DisposeAsync()).Callback(() => _steps.Add("soltar"));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<ServiceCategoryWritten>> RegisterAsync() =>
        new RegisterServiceCategoryCommandHandler(_writer).Handle(new RegisterServiceCategoryCommand("inspection", " Inspección "), Ct);

    private Task<Result<ServiceCategoryWritten>> ChangeAsync(long version = 1, string? bodyCode = null) =>
        new ChangeServiceCategoryCommandHandler(_writer).Handle(
            new ChangeServiceCategoryCommand("INSPECTION", version, "Inspecciones") { BodyCode = bodyCode, Active = true }, Ct);

    private Task<Result<ServiceCategoryWritten>> SwitchAsync(bool active, long version = 1) =>
        new SetServiceCategoryActiveCommandHandler(_writer).Handle(new SetServiceCategoryActiveCommand("INSPECTION", version, active), Ct);

    private ServiceCategory Stored()
    {
        var requested = new NewServiceCategory(CategoryCode.Create("INSPECTION"), Name.Create("Inspección"), CategoryStatus.Inactive);
        var category = ServiceCategory.Register(requested, ActorId.Create("carga-inicial")).Value;
        _categories.Setup(c => c.GetAsync("INSPECTION", It.IsAny<CancellationToken>())).ReturnsAsync(category);
        return category;
    }

    /// <summary>Un servicio que se está guardando no se queda con uno que se desactiva a la vez (D-130).</summary>
    [Fact]
    public async Task Un_cambio_retiene_el_catalogo_desde_antes_de_leerlo_hasta_guardarlo()
    {
        var stored = Stored();
        _categories.Setup(c => c.GetAsync(stored.Code.GetValue(), It.IsAny<CancellationToken>())).Callback(() => _steps.Add("leer")).ReturnsAsync(stored);
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => _steps.Add("guardar")).Returns(Task.CompletedTask);

        (await SwitchAsync(active: true)).IsSuccess.Should().BeTrue();
        (await SwitchAsync(active: false, version: 99)).IsFailure.Should().BeTrue();

        _steps.Should().Equal("retener", "leer", "guardar", "soltar", "retener", "leer", "soltar");
    }

    [Fact]
    public async Task El_alta_nace_desactivada_y_deja_su_asiento()
    {
        ServiceCategory? added = null;
        _categories.Setup(c => c.AddAsync(It.IsAny<ServiceCategory>(), It.IsAny<CancellationToken>())).Callback<ServiceCategory, CancellationToken>((c, _) => added = c);

        (await RegisterAsync()).Value.Should().Be(new ServiceCategoryWritten("INSPECTION", 1));

        (added!.Status, added.Name.GetValue()).Should().Be((CategoryStatus.Inactive, "Inspección"));
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.ServiceCategoryRegistered, added.CategoryId, null, ActorName, null));
    }

    [Fact]
    public async Task El_codigo_no_se_repite_ni_en_una_carrera()
    {
        SaveThrows(new DuplicateKeyConflictException(DuplicateKeyConflictException.ServiceCategoryCode));
        (await RegisterAsync()).Error.Should().Be(ServiceCategoryErrors.CodeNotUnique);

        Stored();
        (await RegisterAsync()).Error.Should().Be(ServiceCategoryErrors.CodeNotUnique);
    }

    [Fact]
    public async Task Un_cambio_dice_primero_que_no_existe_despues_la_version_y_despues_la_regla()
    {
        (await ChangeAsync(version: 9, bodyCode: "OTRA")).Error.Should().Be(ServiceCategoryErrors.NotFound);

        var category = Stored();
        (await ChangeAsync(version: 9, bodyCode: "OTRA")).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await ChangeAsync(bodyCode: "OTRA")).Error.Should().Be(ServiceCategoryErrors.CodeImmutable);
        Appended.Should().BeEmpty();

        (await ChangeAsync(bodyCode: "inspection")).Value.Version.Should().Be(2);
        (category.Name.GetValue(), category.Status).Should().Be(("Inspecciones", CategoryStatus.Active));
        Appended.Should().ContainSingle().Which.Action.Should().Be(AuditActions.ServiceCategoryChanged);
    }

    [Fact]
    public async Task Activar_y_desactivar_dejan_su_asiento()
    {
        Stored();

        (await SwitchAsync(active: true)).Value.Version.Should().Be(2);
        (await SwitchAsync(active: false, version: 2)).Value.Version.Should().Be(3);

        Appended.Select(a => a.Action).Should().Equal(AuditActions.ServiceCategoryActivated, AuditActions.ServiceCategoryDeactivated);
    }

    [Fact]
    public async Task Sin_usuario_no_se_guarda()
    {
        CurrentUser.SetupGet(u => u.ActorId).Returns((string?)null);

        (await RegisterAsync()).Error.Should().Be(ApplicationErrors.UserRequired);
        (await ChangeAsync()).Error.Should().Be(ApplicationErrors.UserRequired);
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public void La_peticion_dice_los_campos_que_estan_mal()
    {
        new RegisterServiceCategoryCommandValidator().Validate(new RegisterServiceCategoryCommand(" ", null)).Errors.Select(e => e.ErrorMessage)
            .Should().Equal("validation.code_required", DomainErrors.Validation.NameRequired);
        new ChangeServiceCategoryCommandValidator().Validate(new ChangeServiceCategoryCommand("A1", 0, " ")).Errors.Select(e => e.ErrorMessage)
            .Should().Equal(ApplicationErrors.Validation.ExpectedVersionInvalid, DomainErrors.Validation.NameRequired);
        new SetServiceCategoryActiveCommandValidator().Validate(new SetServiceCategoryActiveCommand("A1", 0, true)).Errors
            .Should().ContainSingle().Which.ErrorMessage.Should().Be(ApplicationErrors.Validation.ExpectedVersionInvalid);
    }
}
