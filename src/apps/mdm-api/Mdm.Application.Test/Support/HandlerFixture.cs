namespace Mdm.Application.Test.Support;

using Moq;
using Mdm.Application.Common;

/// <summary>Puertos simulados que cada handler de escritura necesita.</summary>
public abstract class HandlerFixture
{
    protected const string ActorName = "usuario-001";

    protected HandlerFixture()
    {
        CurrentUser.SetupGet(u => u.ActorId).Returns(ActorName);
        AuditTrail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(Appended.Add);
        Audit = new RequestAudit(CurrentUser.Object, AuditTrail.Object);
    }

    protected Mock<IUnitOfWork> UnitOfWork { get; } = new();

    protected Mock<ICurrentUser> CurrentUser { get; } = new();

    protected Mock<IAuditTrail> AuditTrail { get; } = new();

    /// <summary>Asientos que la operación dejó en la pista de auditoría, en orden.</summary>
    protected List<AuditEntry> Appended { get; } = [];

    internal RequestAudit Audit { get; }

    protected void SaveThrows(Exception exception) =>
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(exception);
}
