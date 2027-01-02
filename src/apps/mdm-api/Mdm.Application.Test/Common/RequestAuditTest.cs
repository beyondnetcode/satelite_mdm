using FluentAssertions;
using Mdm.Application.Common;
using Mdm.Application.Test.Support;

namespace Mdm.Application.Test.Common;

/// <summary>Lo que la petición añade a cada asiento, sin que lo ponga cada handler (D-139).</summary>
public sealed class RequestAuditTest : HandlerFixture
{
    [Theory]
    [InlineData("4bf92f3577b34da6a3ce929d0e0e4736")]
    [InlineData(null)]
    public void Cada_asiento_lleva_la_correlacion_de_su_peticion(string? correlation)
    {
        CurrentUser.SetupGet(u => u.CorrelationId).Returns(correlation);

        Audit.Record(new AuditEntry("party.suspended", Guid.NewGuid(), null, ActorName, " Impago "));

        var entry = Appended.Should().ContainSingle().Which;
        entry.CorrelationId.Should().Be(correlation);
        entry.Reason.Should().Be("Impago");
    }
}
