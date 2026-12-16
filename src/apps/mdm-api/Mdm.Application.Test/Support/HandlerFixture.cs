namespace Mdm.Application.Test.Support;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Organization.Tenant;
using TenantAggregate = Mdm.Domain.Organization.Tenant.Tenant;

/// <summary>Puertos simulados y ejecutor real: lo que cada handler de escritura necesita.</summary>
public abstract class HandlerFixture
{
    protected HandlerFixture()
    {
        CurrentUser.SetupGet(u => u.ActorId).Returns(TenantMother.ActorName);
        AuditTrail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(Appended.Add);
        Audit = new RequestAudit(CurrentUser.Object, AuditTrail.Object, BranchContext.Object);
        Executor = new TenantMutationExecutor(Tenants.Object, UnitOfWork.Object, Audit);
    }

    protected Mock<ITenantRepository> Tenants { get; } = new();

    protected Mock<IUnitOfWork> UnitOfWork { get; } = new();

    protected Mock<ICurrentUser> CurrentUser { get; } = new();

    protected Mock<IAuditTrail> AuditTrail { get; } = new();

    /// <summary>Sede seleccionada de la petición; por omisión ninguna (se ve todo el tenant).</summary>
    protected Mock<IBranchContext> BranchContext { get; } = new();

    /// <summary>Asientos que la operación dejó en la pista de auditoría, en orden.</summary>
    protected List<AuditEntry> Appended { get; } = [];

    internal RequestAudit Audit { get; }

    internal TenantMutationExecutor Executor { get; }

    protected void Returns(TenantAggregate? tenant) =>
        Tenants.Setup(r => r.GetByIdAsync(It.IsAny<TenantId>(), It.IsAny<CancellationToken>())).ReturnsAsync(tenant);

    /// <summary>Simula la cabecera <c>X-Branch-Id</c> ya validada.</summary>
    protected void SelectBranch(Guid? branchId) =>
        BranchContext.SetupGet(b => b.SelectedBranchId).Returns(branchId);

    protected void SaveThrows(Exception exception) =>
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(exception);

    protected void VerifyNothingPersisted()
    {
        Tenants.Verify(r => r.UpdateAsync(It.IsAny<TenantAggregate>(), It.IsAny<CancellationToken>()), Times.Never);
        Tenants.Verify(r => r.AddAsync(It.IsAny<TenantAggregate>(), It.IsAny<CancellationToken>()), Times.Never);
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Appended.Should().BeEmpty("una operación que no se guarda no deja asiento de auditoría");
    }
}
