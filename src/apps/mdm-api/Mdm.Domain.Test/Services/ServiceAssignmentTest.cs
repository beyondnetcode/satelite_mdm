using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using static Mdm.Domain.Test.Services.ServiceMother;

namespace Mdm.Domain.Test.Services;

/// <summary>Con qué empresas y unidades se usa un uso (S-26 y S-27 de API-MDM-004, D-120).</summary>
public sealed class ServiceAssignmentTest
{
    private static readonly Guid Company = Guid.NewGuid();
    private static readonly CompanyUnitFacts Assigned = new(true, true, true);

    private static string? ErrorOf(Result result) => result.IsFailure ? result.Error : null;

    private static ServiceOperation With(CompanyUnitFacts facts) => By("bruno") with { CompanyUnit = facts };

    private static NewUsageAssignment On(DateOnly from, DateOnly? to = null, string unit = "DEPOT") => new(new CompanyUnit(Company, unit), new Validity(from, to));

    private static AssignmentRef Add(Service service, NewUsageAssignment data) =>
        new(UsageKind.SALE, service.AddAssignment(UsageKind.SALE, data, With(Assigned)).Value);

    private static UsageAssignment Find(Service service, AssignmentRef target) => service.FindUsage(target.Kind)!.FindAssignment(target.AssignmentId)!;

    [Fact]
    public void Se_asocia_con_su_evento_y_sube_la_version_en_uno()
    {
        var service = Active();
        var version = service.Version;

        var target = Add(service, On(Today));

        Find(service, target).Should().BeEquivalentTo(new { Status = AssignmentStatus.Active, CreatedAt = Now, CreatedBy = "bruno", Closure = (object?)null });
        service.Version.Should().Be(version + 1);
        service.Events[^1].Should().Match<ServiceEvent>(e => e.Type == ServiceEventTypes.AssignmentAdded && Equals(e.Detail.Usage, UsageKind.SALE));
        ErrorOf(service.AddAssignment(UsageKind.PURCHASE, On(Today), With(Assigned))).Should().Be(ServiceErrors.NotFound);
    }

    [Fact]
    public void Cada_error_sale_en_el_orden_del_contrato()
    {
        var service = Requested();
        string? Try(NewUsageAssignment data, CompanyUnitFacts facts) => ErrorOf(service.AddAssignment(UsageKind.SALE, data, With(facts)));

        Try(On(Today) with { Target = new CompanyUnit(Guid.Empty, string.Empty) }, CompanyUnitFacts.Unknown).Should().Be(ServiceErrors.Validation.PartyIdRequired);
        Try(On(Today, unit: string.Empty), CompanyUnitFacts.Unknown).Should().Be(PartyBusinessUnitErrors.Validation.BusinessUnitCodeRequired);
        Try(On(Today, unit: new string('X', 51)), CompanyUnitFacts.Unknown).Should().Be(PartyBusinessUnitErrors.Validation.BusinessUnitCodeTooLong);
        Try(On(Today, Today.AddDays(-1)), CompanyUnitFacts.Unknown).Should().Be(DomainErrors.Validation.ValidToBeforeValidFrom);
        Try(On(Today), CompanyUnitFacts.Unknown).Should().Be(ServiceErrors.AssignmentPartyUnknown);
        Try(On(Today), new CompanyUnitFacts(true, null, false)).Should().Be(ServiceErrors.AssignmentUnitUnknown);
        Try(On(Today), new CompanyUnitFacts(true, false, false)).Should().Be(ServiceErrors.AssignmentUnitNotAssigned);
        Try(On(Today), new CompanyUnitFacts(true, false, true)).Should().Be(ServiceErrors.ActivationPending);

        service.WithdrawActivation(null, By()).IsSuccess.Should().BeTrue();
        Try(On(Today), new CompanyUnitFacts(true, false, true)).Should().Be(ServiceErrors.AssignmentUnitInactive);
        Try(On(Today), Assigned).Should().BeNull("un borrador también se asocia");
        Try(On(Today.AddDays(3)), Assigned).Should().Be(ServiceErrors.AssignmentOverlap);
        ErrorOf(In(ServiceStatus.Discontinued).AddAssignment(UsageKind.SALE, On(Today), With(Assigned))).Should().Be(ServiceErrors.Discontinued);
    }

    [Fact]
    public void Una_terminada_ocupa_sus_dias_y_una_anulada_ninguno()
    {
        var service = Active();
        var past = Add(service, On(Today.AddDays(-5)));
        service.EndAssignment(past, new AssignmentEnd(null, "Se vendió"), With(Assigned)).IsSuccess.Should().BeTrue();
        ErrorOf(service.AddAssignment(UsageKind.SALE, On(Today), With(Assigned))).Should().Be(ServiceErrors.AssignmentOverlap);
        ErrorOf(service.AddAssignment(UsageKind.SALE, On(Today, unit: "TRANSPORT"), With(Assigned))).Should().BeNull();

        var future = Add(service, On(Today.AddDays(1)));
        service.EndAssignment(future, new AssignmentEnd(null, null), With(Assigned)).IsSuccess.Should().BeTrue();
        Find(service, future).Validity.To.Should().Be(Today, "no llegó a empezar");
        ErrorOf(service.AddAssignment(UsageKind.SALE, On(Today.AddDays(1)), With(Assigned))).Should().BeNull();
        Find(service, past).Closure.Should().Be(new UsageAssignmentClosure(Now, "bruno", "Se vendió"));
    }

    [Theory]
    [InlineData(-4, "validation.valid_to_before_valid_from")]
    [InlineData(-3, null)]
    [InlineData(5, null)]
    [InlineData(6, "validation.valid_to_after_current_valid_to")]
    public void Terminarla_no_la_alarga_y_como_pronto_la_anula(int offset, string? error)
    {
        var service = Active();
        var target = Add(service, On(Today.AddDays(-2), Today.AddDays(5)));

        ErrorOf(service.EndAssignment(target, new AssignmentEnd(Today.AddDays(offset), null), With(Assigned))).Should().Be(error);
    }

    [Fact]
    public void Se_termina_una_vez_aunque_este_bloqueado_o_con_la_activacion_pedida_pero_no_en_un_servicio_terminal()
    {
        var blocked = Active();
        var (one, other) = (Add(blocked, On(Today)), Add(blocked, On(Today, unit: "TRANSPORT")));
        blocked.BlockUsage(UsageKind.SALE, null, By("bruno")).IsSuccess.Should().BeTrue();
        blocked.Block(null, By("bruno")).IsSuccess.Should().BeTrue();
        string? End(Service service, AssignmentRef target) => ErrorOf(service.EndAssignment(target, new AssignmentEnd(null, null), With(Assigned)));

        End(blocked, one).Should().BeNull();
        End(blocked, one).Should().Be(ServiceErrors.AssignmentAlreadyEnded);
        End(blocked, one with { AssignmentId = Guid.NewGuid() }).Should().Be(ServiceErrors.NotFound);
        End(blocked, one with { Kind = UsageKind.PURCHASE }).Should().Be(ServiceErrors.NotFound);

        var requested = Draft().Value;
        var pending = Add(requested, On(Today));
        requested.RequestActivation(null, By()).IsSuccess.Should().BeTrue();
        End(requested, pending).Should().BeNull();

        blocked.Discontinue("Fin", By("bruno")).IsSuccess.Should().BeTrue();
        End(blocked, other).Should().Be(ServiceErrors.Discontinued);
    }
}
