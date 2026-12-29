using FluentAssertions;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Parties;

/// <summary>Qué socio puede ser la empresa del tenant (D-080).</summary>
public sealed class TenantCompanyTest
{
    private static readonly ActorId Actor = ActorId.Create("ana");

    private static Party Company(params NewRole[] roles) => PartyMother.Registered([PartyMother.Role(RoleType.InternalCompany), .. roles]);

    [Fact]
    public void Una_empresa_del_grupo_vigente_se_vincula_en_la_version_1()
    {
        var party = Company();

        var linked = TenantCompany.Link(party, PartyMother.Today, Actor).Value;

        (linked.PartyId, linked.Version, linked.Audit.CreatedBy).Should().Be((party.PartyId, 1L, "ana"));
    }

    [Fact]
    public void Un_socio_que_no_existe_o_que_no_es_empresa_del_grupo_no_se_vincula()
    {
        TenantCompany.Link(null, PartyMother.Today, Actor).Error.Should().Be(PartyErrors.TenantCompanyPartyNotFound);
        TenantCompany.Link(PartyMother.Registered(PartyMother.Role()), PartyMother.Today, Actor).Error.Should().Be(PartyErrors.TenantCompanyPartyNotEligible);
    }

    [Fact]
    public void Deja_de_ser_empresa_vigente_si_se_suspende_el_socio_o_su_rol_o_si_el_rol_termina()
    {
        var suspended = Company();
        suspended.Suspend(PartyMother.Operation()).IsSuccess.Should().BeTrue();
        var withoutRole = Company();
        withoutRole.SuspendRole(withoutRole.Roles[0].Id, PartyMother.Operation()).IsSuccess.Should().BeTrue();
        var ending = Company();
        ending.TerminateRole(ending.Roles[0].Id, PartyMother.Today, PartyMother.Operation()).IsSuccess.Should().BeTrue();

        suspended.IsCurrentCompany(PartyMother.Today).Should().BeFalse();
        withoutRole.IsCurrentCompany(PartyMother.Today).Should().BeFalse();
        ending.IsCurrentCompany(PartyMother.Today).Should().BeFalse("terminar es inmediato");
        Company().IsCurrentCompany(new DateOnly(2025, 12, 31)).Should().BeFalse("el rol empieza el 1 de enero");
    }

    [Fact]
    public void Cambiar_de_empresa_sube_la_version_y_un_rechazo_no_cambia_nada()
    {
        var company = TenantCompany.Link(Company(), PartyMother.Today, Actor).Value;
        var before = company.PartyId;

        company.Change(PartyMother.Registered(), PartyMother.Today, Actor).Error.Should().Be(PartyErrors.TenantCompanyPartyNotEligible);
        (company.PartyId, company.Version).Should().Be((before, 1L));

        var other = Company();
        company.Change(other, PartyMother.Today, ActorId.Create("luis")).IsSuccess.Should().BeTrue();
        (company.PartyId, company.Version, company.PersistedVersion, company.Audit.UpdatedBy).Should().Be((other.PartyId, 2L, 1L, "luis"));
    }
}
