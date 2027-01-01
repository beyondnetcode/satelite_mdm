using FluentAssertions;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Parties;

/// <summary>Las unidades de negocio de una empresa del grupo (BU-03 a BU-05, D-114). «Hoy» es el 15 de junio de 2026.</summary>
public sealed class PartyBusinessUnitTest
{
    private static readonly DateOnly Today = PartyMother.Today;
    private static readonly AssignableSystem Erp = System(SystemOrigin.GROUP);

    private static readonly PartyOperation Operation = With(new Dictionary<string, AssignableSystem>
    {
        ["ERP"] = Erp,
        ["WMS"] = System(SystemOrigin.INTERNAL),
        ["OFF"] = System(SystemOrigin.GROUP) with { IsActive = false },
        ["CLIENT"] = System(SystemOrigin.CUSTOMER),
    });

    private static AssignableSystem System(SystemOrigin origin) => new(Guid.NewGuid(), true, origin, new Dictionary<string, bool> { ["PRD"] = true, ["OLD"] = false });

    private static PartyOperation With(Dictionary<string, AssignableSystem> systems, bool? unit = true) =>
        PartyMother.Operation(new PartyFacts { BusinessUnitIsActive = unit, Systems = systems });

    private static Party Company(DateOnly? roleEnds = null) => PartyMother.Registered(
        new NewRole(RoleType.InternalCompany, new Validity(new DateOnly(2026, 1, 1), roleEnds), null));

    private static AssignmentTerms Using(params string[] systems) => new(null) { Systems = [.. systems.Select(s => new NewSystemUse(s, null, null))] };

    private static NewAssignment From(DateOnly day, AssignmentTerms? terms = null) => new("DEPOT", day, terms ?? new AssignmentTerms(null));

    private static BusinessUnitAssignment Assigned(Party party, NewAssignment data)
    {
        var id = party.AssignBusinessUnit(data, Operation);
        id.IsSuccess.Should().BeTrue();
        return party.FindAssignment(id.Value)!;
    }

    [Fact]
    public void La_habilita_el_rol_vigente_y_sube_la_version_de_la_empresa()
    {
        var party = Company();

        var assignment = Assigned(party, From(Today, Using("ERP")));

        assignment.RoleId.Should().Be(party.Roles.Single().Id);
        assignment.Systems.Single().Should().Match<SystemUse>(s => s.SystemId == Erp.Id && s.AddedOn == Today && s.IsInUse);
        party.Version.Should().Be(2);
        party.IsEffective(assignment, Today, Today).Should().BeTrue();
    }

    [Fact]
    public void Sin_un_rol_que_las_admita_o_suspendida_no_se_asigna()
    {
        PartyMother.Registered(PartyMother.Role()).AssignBusinessUnit(From(Today), Operation).Error.Should().Be(PartyBusinessUnitErrors.RoleRequired);

        var suspended = Company();
        suspended.Suspend(Operation).IsSuccess.Should().BeTrue();
        suspended.AssignBusinessUnit(From(Today), Operation).Error.Should().Be(PartyErrors.NotActive);
    }

    [Theory]
    [InlineData(null, PartyBusinessUnitErrors.BusinessUnitUnknown)]
    [InlineData(false, PartyBusinessUnitErrors.BusinessUnitInactive)]
    public void La_unidad_existe_y_esta_activa(bool? isActive, string error) =>
        Company().AssignBusinessUnit(From(Today), With([], isActive)).Error.Should().Be(error);

    [Theory]
    [InlineData("NONE", null, PartyBusinessUnitErrors.SystemUnknown)]
    [InlineData("OFF", null, PartyBusinessUnitErrors.SystemInactive)]
    [InlineData("CLIENT", null, PartyBusinessUnitErrors.SystemNotAssignable)]
    [InlineData("ERP", "QAS", PartyBusinessUnitErrors.SystemInstanceUnknown)]
    [InlineData("ERP", "OLD", PartyBusinessUnitErrors.SystemInstanceInactive)]
    public void Un_sistema_es_del_grupo_y_esta_activo_con_su_instancia(string code, string? instance, string error) =>
        Company().AssignBusinessUnit(From(Today, new AssignmentTerms(null) { Systems = [new NewSystemUse(code, instance, null)] }), Operation).Error.Should().Be(error);

    [Fact]
    public void Un_sistema_va_una_vez_y_dentro_de_la_vigencia()
    {
        Company().AssignBusinessUnit(From(Today, Using("ERP", "ERP")), Operation).Error.Should().Be(PartyBusinessUnitErrors.SystemDuplicate);
        Company().AssignBusinessUnit(From(Today, new AssignmentTerms(null) { Systems = [new NewSystemUse("ERP", null, Today.AddDays(-1))] }), Operation)
            .Error.Should().Be(PartyBusinessUnitErrors.SystemDateOutsideAssignment);
    }

    [Fact]
    public void La_vigencia_cabe_en_la_del_rol()
    {
        var ends = Today.AddMonths(6);

        Company(ends).AssignBusinessUnit(From(Today), Operation).Error.Should().Be(PartyBusinessUnitErrors.Validation.ValidToRequired);
        Company(ends).AssignBusinessUnit(From(Today, new AssignmentTerms(ends.AddDays(1))), Operation).Error.Should().Be(PartyBusinessUnitErrors.ValidityOutsideRole);
        Company(ends).AssignBusinessUnit(From(new DateOnly(2025, 12, 31), new AssignmentTerms(ends)), Operation).Error.Should().Be(PartyBusinessUnitErrors.ValidityOutsideRole);
        Company(ends).AssignBusinessUnit(From(Today, new AssignmentTerms(ends)), Operation).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Dos_de_la_misma_unidad_no_comparten_dia()
    {
        var party = Company();
        Assigned(party, From(Today, new AssignmentTerms(Today.AddDays(10))));

        party.AssignBusinessUnit(From(Today.AddDays(10)), Operation).Error.Should().Be(PartyBusinessUnitErrors.Overlap);
        party.AssignBusinessUnit(From(Today.AddDays(11)), Operation).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Cambiar_la_lista_quita_conserva_y_anade_sin_borrar_la_historia()
    {
        var party = Company();
        var assignment = Assigned(party, From(Today.AddDays(-5), Using("ERP", "WMS")));
        var kept = assignment.Systems[0].Id;

        // El ERP pasó a cliente: lo que ya se usa se conserva sin volver a mirar el catálogo.
        var later = With(new Dictionary<string, AssignableSystem> { ["ERP"] = Erp with { Origin = SystemOrigin.CUSTOMER } });
        party.ChangeAssignment(assignment.Id, Using("ERP"), later).IsSuccess.Should().BeTrue();

        var systems = party.FindAssignment(assignment.Id)!.Systems;
        systems.Should().HaveCount(2);
        systems.Single(s => s.IsInUse).Id.Should().Be(kept);
        systems.Single(s => !s.IsInUse).RemovedOn.Should().Be(Today);
    }

    [Fact]
    public void Adelantar_el_hasta_acorta_tambien_lo_que_ya_se_habia_quitado()
    {
        var party = Company();
        var assignment = Assigned(party, From(Today, Using("ERP", "WMS")));
        party.ChangeAssignment(assignment.Id, Using("WMS") with { RemovedOn = Today.AddDays(20) }, Operation).IsSuccess.Should().BeTrue();

        party.ChangeAssignment(assignment.Id, Using("WMS") with { ValidTo = Today.AddDays(30) }, Operation).IsSuccess.Should().BeTrue();
        party.FindAssignment(assignment.Id)!.Systems.Single(s => !s.IsInUse).RemovedOn.Should().Be(Today.AddDays(20));

        party.ChangeAssignment(assignment.Id, Using("WMS") with { ValidTo = Today.AddDays(10) }, Operation).IsSuccess.Should().BeTrue();
        var systems = party.FindAssignment(assignment.Id)!.Systems;
        systems.Single(s => !s.IsInUse).RemovedOn.Should().Be(Today.AddDays(11));
        systems.Should().ContainSingle(s => s.IsInUse);
    }

    [Fact]
    public void Con_el_rol_suspendido_se_quita_y_se_termina_pero_no_se_anade()
    {
        var party = Company();
        var assignment = Assigned(party, From(Today, Using("ERP")));
        party.SuspendRole(assignment.RoleId, Operation).IsSuccess.Should().BeTrue();

        party.IsEffective(party.FindAssignment(assignment.Id)!, Today, Today).Should().BeFalse();
        party.ChangeAssignment(assignment.Id, Using("ERP", "WMS"), Operation).Error.Should().Be(PartyBusinessUnitErrors.RoleRequired);
        party.ChangeAssignment(assignment.Id, Using(), Operation).IsSuccess.Should().BeTrue();
        party.EndAssignment(assignment.Id, null, Operation).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Terminar_es_definitivo_y_una_que_no_empezo_queda_anulada()
    {
        var party = Company();
        var assignment = Assigned(party, From(Today.AddDays(5), Using("ERP")));

        party.EndAssignment(assignment.Id, Today.AddDays(3), Operation).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        party.EndAssignment(assignment.Id, null, Operation).IsSuccess.Should().BeTrue();

        var ended = party.FindAssignment(assignment.Id)!;
        (ended.Validity.To, ended.Closure!.By, ended.DisplayOn(Today)).Should().Be((Today.AddDays(4), "ana", AssignmentDisplay.Ended));
        ended.Systems.Single().Should().Match<SystemUse>(s => s.RemovedOn == s.AddedOn, "nunca se usó");
        party.EndAssignment(assignment.Id, null, Operation).Error.Should().Be(PartyBusinessUnitErrors.Ended);
        party.ChangeAssignment(assignment.Id, new AssignmentTerms(null), Operation).Error.Should().Be(PartyBusinessUnitErrors.Ended);
    }

    [Fact]
    public void Al_terminar_el_rol_terminan_sus_asignaciones_en_la_misma_escritura()
    {
        var party = Company();
        var assignment = Assigned(party, From(Today.AddDays(-5)));
        var version = party.Version;

        party.TerminateRole(assignment.RoleId, Today, Operation).IsSuccess.Should().BeTrue();

        party.FindAssignment(assignment.Id)!.Should().Match<BusinessUnitAssignment>(a => a.Status == AssignmentStatus.Ended && a.Validity.To == Today);
        party.Version.Should().Be(version + 1);
    }

    [Theory]
    [InlineData(-1, AssignmentDisplay.Scheduled)]
    [InlineData(0, AssignmentDisplay.Current)]
    [InlineData(10, AssignmentDisplay.Current)]
    [InlineData(11, AssignmentDisplay.Expired)]
    public void Su_estado_de_un_dia_se_deriva_de_la_vigencia(int offset, AssignmentDisplay expected) =>
        Assigned(Company(), From(Today, new AssignmentTerms(Today.AddDays(10)))).DisplayOn(Today.AddDays(offset)).Should().Be(expected);
}
