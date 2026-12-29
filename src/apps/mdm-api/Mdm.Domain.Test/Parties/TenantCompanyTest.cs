using FluentAssertions;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;

namespace Mdm.Domain.Test.Parties;

/// <summary>Qué socio puede ser la empresa del tenant (D-080).</summary>
public sealed class TenantCompanyTest
{
    private static readonly ActorId Actor = ActorId.Create("ana");
    private static readonly DateTimeOffset Now = new(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
    private static readonly long First = Now.ToUnixTimeMilliseconds();

    private static Party Company(params NewRole[] roles) => PartyMother.Registered([PartyMother.Role(RoleType.InternalCompany), .. roles]);

    [Fact]
    public void Una_empresa_del_grupo_vigente_se_vincula_con_la_version_del_momento()
    {
        var party = Company();

        var linked = TenantCompany.Link(party, PartyMother.Today, Now, Actor).Value;

        (linked.PartyId, linked.Version, linked.Audit.CreatedBy).Should().Be((party.PartyId, First, "ana"));
    }

    [Fact]
    public void Un_vinculo_creado_de_nuevo_no_repite_una_version_del_anterior()
    {
        var removed = TenantCompany.Link(Company(), PartyMother.Today, Now, Actor).Value;
        removed.Change(Company(), PartyMother.Today, Actor).IsSuccess.Should().BeTrue();

        var again = TenantCompany.Link(Company(), PartyMother.Today, Now.AddSeconds(1), Actor).Value;

        again.Version.Should().BeGreaterThan(removed.Version);
    }

    [Fact]
    public void Un_socio_que_no_existe_o_que_no_es_empresa_del_grupo_no_se_vincula()
    {
        TenantCompany.Link(null, PartyMother.Today, Now, Actor).Error.Should().Be(PartyErrors.TenantCompanyPartyNotFound);
        TenantCompany.Link(PartyMother.Registered(PartyMother.Role()), PartyMother.Today, Now, Actor).Error.Should().Be(PartyErrors.TenantCompanyPartyNotEligible);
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
        var company = TenantCompany.Link(Company(), PartyMother.Today, Now, Actor).Value;
        var before = company.PartyId;

        company.Change(PartyMother.Registered(), PartyMother.Today, Actor).Error.Should().Be(PartyErrors.TenantCompanyPartyNotEligible);
        (company.PartyId, company.Version).Should().Be((before, First));

        var other = Company();
        company.Change(other, PartyMother.Today, ActorId.Create("luis")).IsSuccess.Should().BeTrue();
        (company.PartyId, company.Version, company.PersistedVersion, company.Audit.UpdatedBy).Should().Be((other.PartyId, First + 1, First, "luis"));
    }
}
