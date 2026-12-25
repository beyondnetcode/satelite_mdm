using System.Globalization;
using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using static Mdm.Domain.Test.Parties.PartyMother;

namespace Mdm.Domain.Test.Parties;

/// <summary>Alta, estados, identificadores y roles de una Party (INV-PTY-01 a INV-PTY-11 e INV-PTY-34).</summary>
public sealed class PartyTest
{
    private static void ShouldFail(Result result, Party party, string error)
    {
        var version = party.Version;
        result.Error.Should().Be(error);
        party.Version.Should().Be(version, "una escritura rechazada no cambia nada");
    }

    private static Guid Assigned(Party party, NewRole role) => party.AssignRole(role, Operation()).Value;

    [Fact]
    public void Nace_activa_en_la_version_1_con_su_identificador_principal_y_sus_roles()
    {
        var party = Registered(Role(), Role("SUPPLIER"));

        party.Status.Should().Be(PartyStatus.Active);
        party.Version.Should().Be(1);
        party.Code.GetValue().Should().Be("ACME");
        party.PrimaryOn(Today)!.Key.Value.Should().Be(ValidRuc);
        party.Roles.Should().HaveCount(2).And.OnlyContain(r => r.IsCurrent(Today));
    }

    public static TheoryData<string, NewParty, PartyFacts> Rejected => new()
    {
        { PartyErrors.PersonNotSupported, New() with { Type = PartyType.PERSON }, new PartyFacts() },
        { PartyErrors.CodeNotUnique, New(), new PartyFacts { CodeTaken = true } },
        { PartyErrors.IdentifierDuplicate, New(), new PartyFacts { IdentifierTaken = true } },
        { PartyErrors.RoleOverlap, New(Role(), Role()), new PartyFacts() },
        { PartyErrors.RoleTypeUnknown, New(Role("NOPE")), new PartyFacts() },
        // Un 422 gana a un 409, aunque se cumplan los dos.
        { PartyErrors.RoleTypeUnknown, New(Role("NOPE")), new PartyFacts { CodeTaken = true } },
        { PartyErrors.RoleFiscalRequired, New(Role(RoleType.InternalCompany)) with { Identifier = Partida() with { IsPrimary = true } }, new PartyFacts() },
    };

    [Theory]
    [MemberData(nameof(Rejected))]
    public void El_alta_se_rechaza_con_su_codigo(string error, NewParty data, PartyFacts facts) =>
        Party.Register(data, Operation(facts)).Error.Should().Be(error);

    [Theory]
    [InlineData("PE PE-RUC 20100412447", null)]
    [InlineData("PE PE-RUC 20131312955", null)]
    [InlineData("PE PE-RUC 20100412448", PartyErrors.IdentifierCheckDigit)]
    [InlineData("PE PE-RUC 2010041244", PartyErrors.IdentifierFormat)]
    [InlineData("PE PE-RUC 2010041244A", PartyErrors.IdentifierFormat)]
    [InlineData("CL PE-RUC 20100412447", PartyErrors.SchemeUnknown)]
    [InlineData("PE NOPE 20100412447", PartyErrors.SchemeUnknown)]
    [InlineData("EC EC-RUC 1234567890123", PartyErrors.SchemeUnknown)]
    [InlineData("PE PE-DNI 12345678", PartyErrors.SchemeNotAllowed)]
    public void El_identificador_se_valida_contra_su_esquema(string key, string? error)
    {
        var parts = key.Split(' ');
        var identifier = Ruc() with { Key = new IdentifierKey(parts[0], parts[1], parts[2]) };

        var result = Party.Register(New() with { Identifier = identifier }, Operation());

        (result.IsFailure ? result.Error : null).Should().Be(error);
    }

    [Fact]
    public void Suspender_activar_y_archivar_suben_la_version_y_archivar_es_definitivo()
    {
        var party = Registered();

        party.Suspend(Operation()).IsSuccess.Should().BeTrue();
        ShouldFail(party.Suspend(Operation()), party, PartyErrors.AlreadySuspended);
        party.Activate(Operation()).IsSuccess.Should().BeTrue();
        ShouldFail(party.Activate(Operation()), party, PartyErrors.AlreadyActive);
        party.Rename(new PartyNames("Otra", "Marca"), Operation()).IsSuccess.Should().BeTrue();
        party.Archive(Operation()).IsSuccess.Should().BeTrue();

        party.Version.Should().Be(5);
        party.PersistedVersion.Should().Be(1);
        party.Names.Should().Be(new PartyNames("Otra", "Marca"));
        ShouldFail(party.Archive(Operation()), party, PartyErrors.Archived);
        ShouldFail(party.Rename(new PartyNames("X", null), Operation()), party, PartyErrors.Archived);
        ShouldFail(party.AssignRole(Role(), Operation()), party, PartyErrors.Archived);
        ShouldFail(party.AddIdentifier(Partida(), Operation()), party, PartyErrors.Archived);
    }

    [Fact]
    public void Una_fusionada_es_de_solo_lectura()
    {
        var audit = Registered().Audit.GetValue();
        var party = Party.Load(new PartySnapshot(Guid.NewGuid(), PartyType.ORGANIZATION, "M", new PartyNames("M", null), PartyStatus.Merged) { Audit = audit, Version = 3 });

        ShouldFail(party.Suspend(Operation()), party, PartyErrors.Merged);
    }

    [Fact]
    public void Un_principal_nuevo_solo_entra_si_reemplaza_al_anterior_que_vence_la_vispera()
    {
        var party = Registered();
        var next = Ruc(OtherRuc) with { ValidFrom = Today };

        ShouldFail(party.AddIdentifier(next, Operation()), party, PartyErrors.PrimaryExists);
        ShouldFail(
            party.AddIdentifier(next with { ReplacesPrimary = true, ValidFrom = new DateOnly(2026, 1, 1) }, Operation()),
            party,
            PartyErrors.Validation.ValidFromNotAfterPrimary);
        party.AddIdentifier(next with { ReplacesPrimary = true }, Operation()).IsSuccess.Should().BeTrue();

        party.PrimaryOn(Today)!.Key.Value.Should().Be(OtherRuc);
        party.PrimaryOn(Today.AddDays(-1))!.Validity.To.Should().Be(Today.AddDays(-1));
    }

    [Fact]
    public void Un_identificador_secundario_vence_una_vez_y_el_principal_no_se_vence()
    {
        var party = Registered();
        var extra = party.AddIdentifier(Partida(), Operation()).Value;

        ShouldFail(party.ExpireIdentifier(party.PrimaryOn(Today)!.Id, Today, Operation()), party, PartyErrors.PrimaryRequired);
        party.ExpireIdentifier(extra, Today.AddDays(-1), Operation()).IsSuccess.Should().BeTrue();
        ShouldFail(party.ExpireIdentifier(extra, Today, Operation()), party, PartyErrors.IdentifierAlreadyExpired);
        ShouldFail(party.ExpireIdentifier(Guid.NewGuid(), Today, Operation()), party, PartyErrors.NotFound);
        ShouldFail(party.AddIdentifier(Partida("87654321"), Operation(new PartyFacts { IdentifierTaken = true })), party, PartyErrors.IdentifierDuplicate);
    }

    [Fact]
    public void Una_empresa_del_grupo_no_se_queda_sin_identificador_fiscal()
    {
        var party = Registered(Role(RoleType.InternalCompany));
        var partida = Partida() with { IsPrimary = true, ReplacesPrimary = true, ValidFrom = Today };

        ShouldFail(party.AddIdentifier(partida, Operation()), party, PartyErrors.FiscalRequired);

        party.AddIdentifier(Ruc(OtherRuc) with { IsPrimary = false }, Operation()).IsSuccess.Should().BeTrue();
        party.AddIdentifier(partida, Operation()).IsSuccess.Should().BeTrue("queda otro identificador fiscal vigente");
        ShouldFail(
            party.ExpireIdentifier(party.Identifiers.Single(i => i.Key.Value == OtherRuc).Id, Today, Operation()), party, PartyErrors.FiscalRequired);
    }

    [Fact]
    public void El_mismo_rol_vale_a_la_vez_para_dos_empresas_del_grupo()
    {
        var party = Registered(Role(company: Company));

        party.AssignRole(Role(company: OtherCompany), Operation()).IsSuccess.Should().BeTrue();

        party.Roles.Select(r => r.CompanyPartyId).Should().Equal(Company, OtherCompany);
        ShouldFail(party.AssignRole(Role(company: Company), Operation()), party, PartyErrors.RoleOverlap);
        ShouldFail(party.AssignRole(Role(), Operation()), party, PartyErrors.RoleOverlap);
    }

    [Fact]
    public void Un_rol_de_todo_el_tenant_choca_con_el_de_una_empresa()
    {
        var party = Registered(Role());

        ShouldFail(party.AssignRole(Role(company: Company), Operation()), party, PartyErrors.RoleOverlap);
        party.AssignRole(Role("SUPPLIER", Company), Operation()).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void La_empresa_del_rol_debe_ser_otra_y_del_grupo()
    {
        var party = Registered();
        var self = Operation(new PartyFacts { InternalCompanies = new HashSet<Guid> { party.PartyId } });

        ShouldFail(party.AssignRole(Role(company: Guid.NewGuid()), Operation()), party, PartyErrors.RoleCompanyInvalid);
        ShouldFail(party.AssignRole(Role(company: party.PartyId), self), party, PartyErrors.RoleCompanyInvalid);
        ShouldFail(party.AssignRole(Role(RoleType.InternalCompany, Company), Operation()), party, PartyErrors.RoleCompanyNotAllowed);
        ShouldFail(party.AssignRole(Role("OLD"), Operation()), party, PartyErrors.RoleTypeInactive);
        ShouldFail(party.AssignRole(Role("ONLY_PERSON"), Operation()), party, PartyErrors.RoleTypeNotAllowed);
    }

    [Fact]
    public void Un_rol_se_suspende_se_activa_y_se_termina_y_terminado_deja_sitio_a_otro()
    {
        var party = Registered();
        var role = Assigned(party, Role());

        party.SuspendRole(role, Operation()).IsSuccess.Should().BeTrue();
        party.FindRole(role)!.IsCurrent(Today).Should().BeFalse();
        ShouldFail(party.SuspendRole(role, Operation()), party, PartyErrors.RoleAlreadySuspended);
        party.ActivateRole(role, Operation()).IsSuccess.Should().BeTrue();
        ShouldFail(party.ActivateRole(role, Operation()), party, PartyErrors.RoleAlreadyActive);
        party.TerminateRole(role, Today, Operation()).IsSuccess.Should().BeTrue();

        ShouldFail(party.TerminateRole(role, Today, Operation()), party, PartyErrors.RoleTerminated);
        ShouldFail(party.ActivateRole(role, Operation()), party, PartyErrors.RoleTerminated);
        ShouldFail(party.SuspendRole(Guid.NewGuid(), Operation()), party, PartyErrors.NotFound);
        party.AssignRole(Role(), Operation()).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Con_la_Party_suspendida_no_se_asigna_ni_se_reactiva_un_rol_pero_si_se_termina()
    {
        var party = Registered();
        var role = Assigned(party, Role());
        party.SuspendRole(role, Operation());
        party.Suspend(Operation());

        ShouldFail(party.AssignRole(Role("SUPPLIER"), Operation()), party, PartyErrors.NotActive);
        ShouldFail(party.ActivateRole(role, Operation()), party, PartyErrors.NotActive);
        party.TerminateRole(role, Today, Operation()).IsSuccess.Should().BeTrue();
    }

    [Theory]
    [InlineData("2026-01-01/2026-01-31", "2026-01-31/", true)]
    [InlineData("2026-01-01/2026-01-31", "2026-02-01/", false)]
    [InlineData("2026-01-01/", "2030-01-01/2030-01-02", true)]
    [InlineData("2026-03-01/2026-03-31", "2026-01-01/2026-02-28", false)]
    public void La_vigencia_incluye_los_dos_extremos(string one, string other, bool overlaps)
    {
        static DateOnly Day(string text) => DateOnly.ParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture);
        static Validity Of(string range) => range.Split('/') is [var from, { Length: > 0 } to] ? new(Day(from), Day(to)) : new(Day(range[..^1]), null);

        Of(one).Overlaps(Of(other)).Should().Be(overlaps);
        Of(other).Overlaps(Of(one)).Should().Be(overlaps);
    }
}
