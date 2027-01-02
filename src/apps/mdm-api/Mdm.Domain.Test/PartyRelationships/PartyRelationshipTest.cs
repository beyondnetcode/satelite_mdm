using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;
using FluentAssertions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;

namespace Mdm.Domain.Test.PartyRelationships;

/// <summary>Relaciones entre socios y la regla de roles de sus tipos (D-114). «Hoy» es el 15 de junio de 2026.</summary>
public sealed class PartyRelationshipTest
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly ActorId Ana = ActorId.Create("ana");

    private static RelationshipKind Kind(string code = "PARENT_OF", bool isActive = true, bool fromRequired = false) => RelationshipKind.Load(
        new RelationshipKindSnapshot(Guid.NewGuid(), code, new KindLabels("Matriz de", "Matriz", "Filial"), isActive)
        {
            Rules = new RoleRules(["INTERNAL_COMPANY"], []),
            FromRoleRequired = fromRequired,
            Audit = AuditValueObject.Create("carga-inicial").GetValue(),
            Version = 1,
        });

    private static RelatedParty Related(PartyStatus? status = null, DateOnly? roleFrom = null) => new(
        Guid.NewGuid(),
        status ?? PartyStatus.Active,
        [new PartyRole(Guid.NewGuid(), "INTERNAL_COMPANY", PartyRoleStatus.Active, new Validity(roleFrom ?? new DateOnly(2026, 1, 1), null), null)]);

    private static RelationshipFacts Facts(RelatedParty? from = null, RelatedParty? to = null) => new(Kind(), from ?? Related(), to ?? Related());

    private static Result<PartyRelationship> Start(RelationshipFacts facts, string kind = "PARENT_OF") => PartyRelationship.Start(
        new RelationshipTerms(facts.From?.Id ?? Guid.NewGuid(), facts.To?.Id ?? Guid.NewGuid(), kind, new Validity(Today, null)), facts, Ana);

    [Fact]
    public void Empieza_activa_en_la_version_1_y_terminarla_es_definitivo()
    {
        var relationship = Start(Facts()).Value;
        (relationship.Status, relationship.Version).Should().Be((RelationshipStatus.Active, 1L));

        relationship.End(Today.AddDays(-1), Today, Ana).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        relationship.End(Today, Today, Ana).IsSuccess.Should().BeTrue();
        relationship.End(Today, Today, Ana).Error.Should().Be(PartyRelationshipErrors.AlreadyEnded);

        (relationship.Status, relationship.Terms.Validity.To, relationship.Version).Should().Be((RelationshipStatus.Ended, Today, 2L));
    }

    private static PartyRelationship Starting(DateOnly from) => PartyRelationship.Load(
        new PartyRelationshipSnapshot(Guid.NewGuid(), new RelationshipTerms(Guid.NewGuid(), Guid.NewGuid(), "PARENT_OF", new Validity(from, null)), RelationshipStatus.Active)
        {
            Audit = AuditValueObject.Create("ana").GetValue(),
            Version = 1,
        });

    /// <summary>D-141: anularla la deja terminada el día anterior a su «desde», se diga esa fecha o ninguna.</summary>
    [Theory]
    [InlineData(1, true)]
    [InlineData(1, false)]
    [InlineData(30, true)]
    [InlineData(30, false)]
    public void Una_que_no_empezo_se_anula_y_es_definitivo(int startsIn, bool saysWhen)
    {
        var from = Today.AddDays(startsIn);
        var relationship = Starting(from);

        relationship.End(saysWhen ? from.AddDays(-1) : null, Today, Ana).IsSuccess.Should().BeTrue();

        (relationship.Status, relationship.Terms.Validity, relationship.Version).Should().Be((RelationshipStatus.Ended, new Validity(from, from.AddDays(-1)), 2L));
        relationship.End(null, Today, Ana).Error.Should().Be(PartyRelationshipErrors.AlreadyEnded);
    }

    [Theory]
    [InlineData(0, -1)]
    [InlineData(-10, -11)]
    [InlineData(30, 28)]
    [InlineData(30, 0)]
    public void Una_que_ya_empezo_no_se_anula_y_la_que_no_solo_el_dia_anterior_a_su_inicio(int startsIn, int endsIn)
    {
        var relationship = Starting(Today.AddDays(startsIn));

        relationship.End(Today.AddDays(endsIn), Today, Ana).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);

        (relationship.Status, relationship.Version).Should().Be((RelationshipStatus.Active, 1L));
    }

    [Fact]
    public void Terminar_sin_fecha_una_que_ya_empezo_es_hoy()
    {
        foreach (var from in new[] { Today, Today.AddDays(-10) })
        {
            var relationship = Starting(from);
            relationship.End(null, Today, Ana).IsSuccess.Should().BeTrue();
            relationship.Terms.Validity.To.Should().Be(Today);
        }
    }

    [Fact]
    public void El_tipo_y_los_dos_socios_existen_y_son_distintos()
    {
        var party = Related();

        Start(Facts(party, party)).Error.Should().Be(PartyRelationshipErrors.SelfReference);
        Start(Facts() with { Kind = null }).Error.Should().Be(PartyRelationshipErrors.KindUnknown);
        Start(Facts() with { Kind = Kind(isActive: false) }).Error.Should().Be(PartyRelationshipErrors.KindUnknown);
        Start(Facts() with { To = null }).Error.Should().Be(PartyRelationshipErrors.PartyNotFound);
    }

    [Fact]
    public void Solo_un_tipo_jerarquico_rechaza_un_ciclo()
    {
        Start(Facts() with { ClosesCycle = true }).Error.Should().Be(PartyRelationshipErrors.Cycle);
        Start(Facts() with { ClosesCycle = true, Kind = Kind("AGENT_OF") }, "AGENT_OF").IsSuccess.Should().BeTrue();
    }

    [Fact]
    public void Cada_extremo_cumple_la_regla_el_dia_en_que_empieza()
    {
        var without = Related() with { Roles = [] };

        var missing = Start(Facts(without));
        missing.Error.Should().Be(PartyRelationshipErrors.RoleRequired);
        missing.Details.Should().Contain(new KeyValuePair<string, object>("end", "from")).And.Contain(new KeyValuePair<string, object>("partyId", without.Id));
        Start(Facts(Related(roleFrom: Today.AddDays(1)))).Error.Should().Be(PartyRelationshipErrors.RoleNotCurrent);
        Start(Facts(to: without)).IsSuccess.Should().BeTrue("el destino no tiene regla");
    }

    [Fact]
    public void Un_socio_cerrado_no_se_relaciona_uno_suspendido_si_y_no_se_repite()
    {
        Start(Facts(Related(PartyStatus.Archived))).Error.Should().Be(PartyRelationshipErrors.PartyNotActive);
        Start(Facts(to: Related(PartyStatus.Merged))).Error.Should().Be(PartyRelationshipErrors.PartyNotActive);
        Start(Facts(Related(PartyStatus.Suspended))).IsSuccess.Should().BeTrue();
        Start(Facts() with { Overlaps = true }).Error.Should().Be(PartyRelationshipErrors.Overlap);
    }

    [Fact]
    public void La_regla_de_roles_se_cambia_entera_y_sube_la_version_del_tipo()
    {
        var types = new Dictionary<string, bool> { ["INTERNAL_COMPANY"] = false, ["CUSTOMER"] = true, ["OLD"] = false };
        string? Replace(RoleRules rules, bool isInUse = false, bool fromRequired = false) =>
            Kind(fromRequired: fromRequired).ReplaceRules(rules, new RoleRuleFacts(types, isInUse), Ana) is { IsFailure: true } failed ? failed.Error : null;

        Replace(new RoleRules(["NONE"], [])).Should().Be(RelationshipKindErrors.RoleTypeUnknown);
        Replace(new RoleRules([], []), fromRequired: true).Should().Be(RelationshipKindErrors.EndRuleRequired);
        Replace(new RoleRules(["OLD"], [])).Should().Be(RelationshipKindErrors.RoleTypeInactive);
        Replace(new RoleRules(["CUSTOMER", "CUSTOMER"], [])).Should().Be(RelationshipKindErrors.Validation.RoleTypeCodesDuplicate);
        Replace(new RoleRules(["CUSTOMER"], []), isInUse: true).Should().Be(RelationshipKindErrors.RoleInUse);
        Replace(new RoleRules(["INTERNAL_COMPANY", "CUSTOMER"], [])).Should().BeNull("uno que ya estaba se conserva aunque esté desactivado");

        var kind = Kind();
        kind.ReplaceRules(new RoleRules([], ["CUSTOMER"]), new RoleRuleFacts(types, false), Ana).IsSuccess.Should().BeTrue();
        (kind.Version, kind.Rules.From.Count, kind.Rules.To.Single()).Should().Be((2L, 0, "CUSTOMER"));
    }
}
