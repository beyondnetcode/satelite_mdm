namespace Mdm.Application.Test.Branches;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Organization.Abstractions;
using Mdm.Application.Organization.Branches.Queries;

/// <summary>
/// Validación de pertenencia de la sede seleccionada: sin sede no se consulta nada; una sede del tenant se
/// acepta; una que no está en el tenant (inexistente o de otro tenant, indistinguibles) es <c>auth.branch_forbidden</c>.
/// </summary>
public sealed class ResolveSelectedBranchQueryHandlerTest
{
    private static readonly CancellationToken Ct = CancellationToken.None;

    private readonly Mock<IBranchContext> _branchContext = new();
    private readonly Mock<ITenantReadStore> _store = new();

    private ResolveSelectedBranchQueryHandler Handler() => new(_branchContext.Object, _store.Object);

    [Fact]
    public async Task Sin_sede_seleccionada_devuelve_null_sin_consultar_el_almacen()
    {
        _branchContext.SetupGet(b => b.SelectedBranchId).Returns((Guid?)null);

        var result = await Handler().Handle(new ResolveSelectedBranchQuery(), Ct);

        result.IsSuccess.Should().BeTrue();
        result.Value.Should().BeNull();
        _store.Verify(s => s.BranchExistsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Sede_del_tenant_se_acepta_y_se_devuelve()
    {
        var branchId = Guid.NewGuid();
        _branchContext.SetupGet(b => b.SelectedBranchId).Returns(branchId);
        _store.Setup(s => s.BranchExistsAsync(branchId, Ct)).ReturnsAsync(true);

        var result = await Handler().Handle(new ResolveSelectedBranchQuery(), Ct);

        result.Value.Should().Be(branchId);
    }

    [Fact]
    public async Task Sede_ausente_del_tenant_falla_con_branch_forbidden()
    {
        var branchId = Guid.NewGuid();
        _branchContext.SetupGet(b => b.SelectedBranchId).Returns(branchId);
        _store.Setup(s => s.BranchExistsAsync(branchId, Ct)).ReturnsAsync(false);

        var result = await Handler().Handle(new ResolveSelectedBranchQuery(), Ct);

        result.Error.Should().Be(ApplicationErrors.BranchForbidden);
    }
}
