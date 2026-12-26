namespace Mdm.Domain.Test.Geography;

using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;

/// <summary>Sucesiones: qué se admite por tipo, quién decide, qué direcciones toca y cómo avanza cada lugar.</summary>
public sealed class SuccessionTest
{
    private static readonly Guid Country = Guid.NewGuid();
    private static readonly Guid Province = Guid.NewGuid();
    private static readonly Guid OtherProvince = Guid.NewGuid();
    private static readonly Guid A = Guid.NewGuid();
    private static readonly Guid B = Guid.NewGuid();
    private static readonly Guid C = Guid.NewGuid();
    private static readonly DateOnly Effective = new(2027, 1, 1);
    private static readonly DateTimeOffset Now = new(2026, 12, 26, 10, 0, 0, TimeSpan.Zero);
    private static readonly SuccessionDecision ByBruno = new("bruno", Now, "Revisado");

    private static PlaceFacts District(Guid id, string code) => new(id, PlaceType.AdministrativeDivision, PlaceStatus.Active, Country)
    {
        Level = 3,
        ParentId = Province,
        Codes = new Dictionary<string, string> { ["UBIGEO-INEI"] = code },
    };

    private static PlaceFacts ProvinceFacts(Guid id, string code) => District(id, code) with { Level = 2, ParentId = Country, HasChildren = true, HasDescendants = true };

    private static SuccessionFacts Facts(params PlaceFacts[] changed)
    {
        var all = new[] { District(A, "150101"), District(B, "150102"), District(C, "150103"), ProvinceFacts(Province, "1501"), ProvinceFacts(OtherProvince, "1502") };
        return new(all.Select(p => Array.Find(changed, c => c.Id == p.Id) ?? p).ToDictionary(p => p.Id), new CodeFacts("^[0-9]{2}([0-9]{2}){0,2}$", CodePrefixRule.ParentValue, false));
    }

    private static SuccessionParticipant Predecessor(Guid place, bool? continues) => new(Guid.NewGuid(), place, ParticipantRole.Predecessor) { Continues = continues };

    private static SuccessionParticipant Successor(Guid place) => new(Guid.NewGuid(), place, ParticipantRole.Successor);

    private static SuccessionParticipant Subject(Guid place) => new(Guid.NewGuid(), place, ParticipantRole.Subject);

    private static SuccessionState Draft(SuccessionType type, params SuccessionParticipant[] participants) =>
        new(Guid.NewGuid(), type, SuccessionStatus.Proposed, 0) { LegalAct = "Ley 1", EffectiveOn = Effective, ProposedBy = "ana", ProposedAt = Now, Participants = participants };

    private static Succession Merge() => Succession.Propose(Draft(SuccessionType.Merge, Predecessor(A, false), Predecessor(B, true)), Facts()).Value;

    public static TheoryData<string, SuccessionState> Admitidas() => new()
    {
        { "fusión en un distrito nuevo", Draft(SuccessionType.Merge, Predecessor(A, false), Predecessor(B, false), Successor(C)) },
        { "fusión en el que absorbe", Draft(SuccessionType.Merge, Predecessor(A, false), Predecessor(B, true)) },
        { "división que conserva el original", Draft(SuccessionType.Split, Predecessor(A, true), Successor(B)) },
        { "división que lo termina", Draft(SuccessionType.Split, Predecessor(A, false), Successor(B), Successor(C)) },
        { "creación con territorio de dos", Draft(SuccessionType.Creation, Predecessor(A, true), Predecessor(B, true), Successor(C)) },
        { "cambio de nombre", Draft(SuccessionType.Rename, Subject(A) with { NewOfficialName = "Nuevo" }) },
        { "cambio de código", Draft(SuccessionType.Recoding, Subject(A) with { NewCode = new("UBIGEO-INEI", "150199") }) },
        { "cambio de provincia", Draft(SuccessionType.Reassignment, Subject(A) with { NewParentId = OtherProvince }) },
    };

    [Theory]
    [MemberData(nameof(Admitidas))]
    public void Se_propone_si_los_participantes_casan_con_el_tipo(string reason, SuccessionState draft)
    {
        var proposed = Succession.Propose(draft, Facts());

        proposed.IsSuccess.Should().BeTrue(reason);
        proposed.Value.Should().Match<Succession>(s => s.Version == 1 && s.Status == SuccessionStatus.Proposed && s.PersistedVersion == 0);
    }

    public static TheoryData<string, SuccessionState> Mal_formadas() => new()
    {
        { "una fusión necesita dos que cedan", Draft(SuccessionType.Merge, Predecessor(A, false), Successor(B)) },
        { "y un solo resultado", Draft(SuccessionType.Merge, Predecessor(A, true), Predecessor(B, true)) },
        { "una división, un solo origen", Draft(SuccessionType.Split, Predecessor(A, true), Predecessor(B, true), Successor(C)) },
        { "quien cede para crear otro sigue", Draft(SuccessionType.Creation, Predecessor(A, false), Successor(B)) },
        { "un lugar no se repite", Draft(SuccessionType.Merge, Predecessor(A, false), Predecessor(A, false), Successor(B)) },
        { "hay que decir si continúa", Draft(SuccessionType.Merge, Predecessor(A, null), Predecessor(B, true)) },
        { "un cambio de nombre lleva nombre", Draft(SuccessionType.Rename, Subject(A)) },
        { "y solo nombre", Draft(SuccessionType.Rename, Subject(A) with { NewOfficialName = "X", NewParentId = OtherProvince }) },
        { "un sucesor no trae datos", Draft(SuccessionType.Split, Predecessor(A, true), Successor(B) with { NewOfficialName = "X" }) },
        { "un cambio de código es de un solo lugar", Draft(SuccessionType.Recoding, Subject(A) with { NewCode = new("UBIGEO-INEI", "150199") }, Successor(B)) },
        { "el lugar existe", Draft(SuccessionType.Rename, Subject(Guid.NewGuid()) with { NewOfficialName = "X" }) },
        { "y todos son del mismo nivel", Draft(SuccessionType.Merge, Predecessor(A, false), Predecessor(Province, true)) },
    };

    [Theory]
    [MemberData(nameof(Mal_formadas))]
    public void No_se_propone_si_no_casan(string reason, SuccessionState draft) =>
        Succession.Propose(draft, Facts()).Error.Should().Be(SuccessionErrors.ParticipantsInvalid, reason);

    public static TheoryData<string, PlaceFacts> Lugares_que_no_lo_admiten() => new()
    {
        { DomainErrors.Geography.PlaceHistorical, District(A, "150101") with { Status = PlaceStatus.Historical } },
        { SuccessionErrors.PendingReview, District(B, "150102") with { IsInOpenSuccession = true } },
        { SuccessionErrors.HasChildren, District(A, "150101") with { HasChildren = true } },
        { SuccessionErrors.ParticipantsInvalid, District(A, "150101") with { ValidFrom = Effective } },
        { SuccessionErrors.ParticipantsInvalid, District(A, "150101") with { Type = PlaceType.Locality } },
    };

    [Theory]
    [MemberData(nameof(Lugares_que_no_lo_admiten))]
    public void Un_lugar_que_no_lo_admite_lo_impide_al_proponer_y_al_aprobar(string error, PlaceFacts place)
    {
        Succession.Propose(Draft(SuccessionType.Merge, Predecessor(A, false), Predecessor(B, true)), Facts(place)).Error.Should().Be(error);
        Merge().Approve(ByBruno, Facts(place)).Error.Should().Be(error);
    }

    public static TheoryData<string, SuccessionParticipant, SuccessionFacts> Cambios_imposibles()
    {
        SuccessionParticipant To(string code, string scheme = "UBIGEO-INEI") => Subject(A) with { NewCode = new(scheme, code) };
        SuccessionParticipant Into(Guid parent) => Subject(A) with { NewParentId = parent };
        return new()
        {
            { SuccessionErrors.SchemeUnknown, To("150199", "OTRO"), Facts() },
            { SuccessionErrors.SchemeUnknown, To("150199"), Facts() with { Code = null } },
            { SuccessionErrors.CodeInvalidFormat, To("1501"), Facts() },
            { SuccessionErrors.CodeInvalidFormat, To("15019X"), Facts() },
            { SuccessionErrors.CodeHierarchyMismatch, To("150299"), Facts() },
            { SuccessionErrors.CodeDuplicate, To("150199"), Facts() with { Code = Facts().Code! with { IsTaken = true } } },
            { SuccessionErrors.ParentNotFound, Into(Guid.NewGuid()), Facts() },
            { SuccessionErrors.ParentLevelInvalid, Into(B), Facts() },
            { SuccessionErrors.ParentLevelInvalid, Into(Province), Facts() },
            { SuccessionErrors.ParentInactive, Into(OtherProvince), Facts(ProvinceFacts(OtherProvince, "1502") with { Status = PlaceStatus.Inactive }) },
            { SuccessionErrors.HasChildren, Into(OtherProvince), Facts(District(A, "150101") with { HasDescendants = true }) },
        };
    }

    [Theory]
    [MemberData(nameof(Cambios_imposibles))]
    public void Un_codigo_o_un_padre_que_no_valen_se_rechazan(string error, SuccessionParticipant subject, SuccessionFacts facts)
    {
        var type = subject.NewCode is null ? SuccessionType.Reassignment : SuccessionType.Recoding;

        Succession.Propose(Draft(type, subject), facts).Error.Should().Be(error);
    }

    [Fact]
    public void Decide_otra_persona_una_sola_vez_y_con_los_que_quedan_activos()
    {
        var succession = Merge();

        succession.Approve(ByBruno with { DecidedBy = "ana" }, Facts()).Error.Should().Be(SuccessionErrors.SameActor);
        succession.Approve(ByBruno, Facts(District(B, "150102") with { Status = PlaceStatus.Inactive })).Error.Should().Be(SuccessionErrors.SuccessorNotActive);
        succession.Approve(ByBruno, Facts()).IsSuccess.Should().BeTrue();

        succession.Should().Match<Succession>(s => s.Version == 2 && s.Status == SuccessionStatus.Approved && s.State.Decision == ByBruno);
        succession.Reject(ByBruno).Error.Should().Be(SuccessionErrors.AlreadyDecided);
        var rejected = Merge();
        rejected.Reject(ByBruno).IsSuccess.Should().BeTrue();
        rejected.Status.Should().Be(SuccessionStatus.Rejected);
    }

    [Fact]
    public void Las_direcciones_que_se_revisan_son_las_de_quien_cede_y_no_las_de_quien_absorbe()
    {
        Merge().AffectedPlaceIds.Should().Equal(A);
        Merge().ResultPlaceIds.Should().Equal(B);
        var split = Succession.Propose(Draft(SuccessionType.Split, Predecessor(A, true), Successor(B)), Facts()).Value;
        split.AffectedPlaceIds.Should().Equal(A);
        split.ResultPlaceIds.Should().Equal(A, B);
        Succession.Propose(Draft(SuccessionType.Rename, Subject(A) with { NewOfficialName = "X" }), Facts()).Value.AffectedPlaceIds.Should().BeEmpty();
    }

    [Fact]
    public void Cada_lugar_avanza_por_su_cuenta_y_el_ultimo_deja_la_sucesion_aplicada()
    {
        var succession = Merge();
        succession.Approve(ByBruno, Facts());
        var (first, second) = (succession.State.Participants[0].Id, succession.State.Participants[1].Id);

        succession.CheckApply(succession.State.Participants[0], Facts(District(A, "150101") with { HasChildren = true })).Should().Be(SuccessionErrors.HasChildren);
        succession.CheckApply(succession.State.Participants[0], Facts()).Should().BeNull();
        succession.CheckApply(succession.State.Participants[0], new SuccessionFacts(new Dictionary<Guid, PlaceFacts>(), null)).Should().Be(SuccessionErrors.ParticipantsInvalid);
        succession.MarkApplied(first, Now);
        succession.Status.Should().Be(SuccessionStatus.Approved);
        succession.MarkApplied(second, Now);
        succession.Status.Should().Be(SuccessionStatus.Applied);
    }

    [Fact]
    public void Un_lugar_que_falla_se_reintenta_solo_hasta_cinco_veces_y_despues_lo_pide_una_persona()
    {
        var succession = Merge();
        succession.Approve(ByBruno, Facts());
        var id = succession.State.Participants[0].Id;
        SuccessionParticipant Current() => succession.State.Participants[0];

        succession.Retry(Guid.NewGuid()).Error.Should().Be(SuccessionErrors.ParticipantNotFound);
        for (var i = 1; i < Succession.MaxAttempts; i++)
        {
            succession.MarkFailed(id, ("server.unexpected_error", false), Now);
        }

        Current().FailedAt.Should().BeNull();
        succession.Retry(id).Error.Should().Be(SuccessionErrors.ParticipantNotFailed);
        succession.MarkFailed(id, ("server.unexpected_error", false), Now);
        Current().FailedAt.Should().Be(Now);
        succession.Retry(id).IsSuccess.Should().BeTrue();
        Current().Should().Match<SuccessionParticipant>(p => p.Attempts == 0 && p.FailedAt == null && p.FailureReason == null);
        succession.MarkFailed(id, (SuccessionErrors.CodeDuplicate, true), Now);
        Current().FailedAt.Should().Be(Now, "repetirlo daría lo mismo");
    }

    [Fact]
    public void Una_direccion_se_reasigna_a_un_lugar_que_queda_o_se_conserva_y_solo_tras_aprobar()
    {
        var succession = Merge();
        succession.CheckReview(AddressReviewDecision.Keep, null).Should().Be(SuccessionErrors.NotApproved);
        succession.Approve(ByBruno, Facts());

        succession.CheckReview(AddressReviewDecision.Reassign, B).Should().BeNull();
        succession.CheckReview(AddressReviewDecision.Keep, null).Should().BeNull();
        succession.CheckReview(AddressReviewDecision.Reassign, A).Should().Be(SuccessionErrors.TargetInvalid);
        succession.CheckReview(AddressReviewDecision.Reassign, null).Should().Be(SuccessionErrors.TargetInvalid);
        succession.CheckReview(AddressReviewDecision.Keep, B).Should().Be(SuccessionErrors.TargetInvalid);
    }
}
