namespace Mdm.Application.Test.PartyRelationships;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Application.PartyRelationships;
using Mdm.Application.Test.Support;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using Mdm.Domain.PartyRelationships;

/// <summary>Relaciones entre socios y reglas de roles de sus tipos, con puertos simulados. «Hoy» es el 14 de junio de 2026 en Lima.</summary>
public sealed class PartyRelationshipHandlersTest : HandlerFixture
{
    private static readonly DateOnly Today = new(2026, 6, 14);
    private static readonly Guid From = Guid.NewGuid();
    private static readonly Guid To = Guid.NewGuid();

    private readonly Mock<IPartyRelationshipRepository> _relationships = new();
    private readonly Mock<IRelationshipKindRepository> _kinds = new();
    private readonly Mock<IAsyncDisposable> _turn = new();
    private readonly BusinessClock _clock;
    private RelationshipFacts _facts;

    public PartyRelationshipHandlersTest()
    {
        var time = new Mock<TimeProvider>();
        time.Setup(c => c.GetUtcNow()).Returns(new DateTimeOffset(2026, 6, 15, 2, 0, 0, TimeSpan.Zero));
        _clock = new BusinessClock(time.Object);
        _facts = new RelationshipFacts(Kind(), new RelatedParty(From, PartyStatus.Active, []), new RelatedParty(To, PartyStatus.Active, []));
        _relationships.Setup(r => r.LockStartsAsync("AGENT_OF", It.IsAny<CancellationToken>())).ReturnsAsync(_turn.Object);
        _kinds.Setup(k => k.LockRulesAsync(It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(_turn.Object);
        _relationships.Setup(r => r.GetFactsAsync(It.IsAny<RelationshipTerms>(), It.IsAny<CancellationToken>())).ReturnsAsync(() => _facts);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static RelationshipKind Kind() => RelationshipKind.Load(new RelationshipKindSnapshot(Guid.NewGuid(), "AGENT_OF", new KindLabels("Agente de", "Agente", "Representada"), true)
    {
        Rules = new RoleRules([], []),
        Audit = BeyondNetCode.Shell.Ddd.ValueObjects.Audit.AuditValueObject.Create("x").GetValue(),
        Version = 3,
    });

    private PartyRelationshipWriter Writer => new(_relationships.Object, UnitOfWork.Object, Audit, _clock);

    private Task<Result<PartyRelationshipWritten>> StartAsync() =>
        new StartPartyRelationshipCommandHandler(Writer).Handle(new StartPartyRelationshipCommand(From, To, " AGENT_OF "), Ct);

    private Task<Result<PartyRelationshipWritten>> EndAsync(Guid id, long version, DateOnly? validTo = null) =>
        new EndPartyRelationshipCommandHandler(Writer).Handle(new EndPartyRelationshipCommand(id, version, validTo, "Motivo"), Ct);

    [Fact]
    public async Task Empieza_hoy_en_su_turno_y_deja_su_asiento()
    {
        PartyRelationship? added = null;
        _relationships.Setup(r => r.AddAsync(It.IsAny<PartyRelationship>(), It.IsAny<CancellationToken>())).Callback<PartyRelationship, CancellationToken>((r, _) => added = r);
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => _turn.Verify(t => t.DisposeAsync(), Times.Never, "guarda antes de ceder el turno"));

        (await StartAsync()).Value.Version.Should().Be(1);

        added!.Terms.Should().Be(new RelationshipTerms(From, To, "AGENT_OF", new Validity(Today, null)));
        _turn.Verify(t => t.DisposeAsync(), Times.Once);
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.PartyRelationshipStarted, added.RelationshipId, null, ActorName, null));
    }

    [Fact]
    public async Task Una_que_falla_cede_el_turno_y_no_guarda_nada()
    {
        _facts = _facts with { Overlaps = true };

        (await StartAsync()).Error.Should().Be(PartyRelationshipErrors.Overlap);

        _turn.Verify(t => t.DisposeAsync(), Times.Once);
        Appended.Should().BeEmpty();
    }

    [Fact]
    public async Task Terminar_dice_primero_que_no_existe_despues_la_fecha_y_despues_la_version()
    {
        (await EndAsync(Guid.NewGuid(), 9, Today.AddDays(-9))).Error.Should().Be(PartyRelationshipErrors.NotFound);
        var relationship = PartyRelationship.Start(new RelationshipTerms(From, To, "AGENT_OF", new Validity(Today, null)), _facts, ActorId.Create("x")).Value;
        _relationships.Setup(r => r.GetAsync(relationship.RelationshipId, It.IsAny<CancellationToken>())).ReturnsAsync(relationship);

        (await EndAsync(relationship.RelationshipId, 9, Today.AddDays(-9))).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        (await EndAsync(relationship.RelationshipId, 9)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await EndAsync(relationship.RelationshipId, 1)).Value.Version.Should().Be(2);
        relationship.Terms.Validity.To.Should().Be(Today);
        Appended.Should().ContainSingle().Which.Reason.Should().Be("Motivo");
    }

    /// <summary>D-141: el orden de los fallos no cambia, y anular deja el mismo asiento que terminar.</summary>
    [Fact]
    public async Task Terminar_sin_fecha_una_que_no_empezo_la_anula_con_su_version_y_su_asiento()
    {
        var from = Today.AddDays(10);
        var relationship = PartyRelationship.Start(new RelationshipTerms(From, To, "AGENT_OF", new Validity(from, null)), _facts, ActorId.Create("x")).Value;
        _relationships.Setup(r => r.GetAsync(relationship.RelationshipId, It.IsAny<CancellationToken>())).ReturnsAsync(relationship);

        (await EndAsync(relationship.RelationshipId, 9, Today)).Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        (await EndAsync(relationship.RelationshipId, 9)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        Appended.Should().BeEmpty();
        (await EndAsync(relationship.RelationshipId, 1)).Value.Version.Should().Be(2);

        relationship.Terms.Validity.Should().Be(new Validity(from, from.AddDays(-1)));
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.PartyRelationshipEnded, relationship.RelationshipId, null, ActorName, "Motivo"));
        (await EndAsync(relationship.RelationshipId, 2)).Error.Should().Be(PartyRelationshipErrors.AlreadyEnded);
    }

    [Fact]
    public async Task La_lista_pide_un_filtro_y_no_mezcla_las_dos_paginaciones()
    {
        var store = new Mock<IPartyRelationshipReadStore>();
        store.Setup(s => s.ListAsync(It.IsAny<RelationshipFilter>(), It.IsAny<RelationshipWindow>(), It.IsAny<CancellationToken>())).ReturnsAsync(new RelationshipRows([], null, null));
        var handler = new ListPartyRelationshipsQueryHandler(store.Object, _clock);

        var missing = await handler.Handle(new ListPartyRelationshipsQuery { CurrentOnly = true }, Ct);
        missing.Error.Should().Be(PartyListErrors.FilterRequired);
        missing.Details.Should().ContainSingle(d => d.Key == "requiredFilters");
        (await handler.Handle(new ListPartyRelationshipsQuery { PartyId = From, Limit = 5, Page = 1 }, Ct)).Error.Should().Be(PartyListErrors.PaginationModeConflict);
        (await handler.Handle(new ListPartyRelationshipsQuery { PartyId = From, Limit = 201 }, Ct)).Error.Should().Be(PartyListErrors.LimitOutOfRange);
        (await handler.Handle(new ListPartyRelationshipsQuery { PartyId = From, Cursor = "x" }, Ct)).Error.Should().Be(PartyListErrors.CursorInvalid);
        (await handler.Handle(new ListPartyRelationshipsQuery { PartyId = From, Limit = 5 }, Ct)).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public async Task La_regla_de_roles_llega_entera_y_el_fallo_dice_de_que_extremo_es()
    {
        var kind = Kind();
        _kinds.Setup(k => k.GetAsync("AGENT_OF", It.IsAny<CancellationToken>())).ReturnsAsync(kind);
        _kinds.Setup(k => k.GetFactsAsync(kind, It.IsAny<(RoleRules, DateOnly)>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new RoleRuleFacts(new Dictionary<string, bool> { ["CUSTOMER"] = true, ["SUPPLIER"] = true }, false));
        var handler = new ChangeRoleRulesCommandHandler(new RelationshipKindWriter(_kinds.Object, UnitOfWork.Object, Audit, _clock));

        var missing = await handler.Handle(new ChangeRoleRulesCommand("AGENT_OF", 3) { From = ["CUSTOMER"] }, Ct);
        (missing.Error, missing.Details.Single().Value).Should().Be((RelationshipKindErrors.Validation.RoleTypeCodesRequired, "toRoleTypeCodes"));
        (await handler.Handle(new ChangeRoleRulesCommand("OTRO", 3) { From = [], To = [] }, Ct)).Error.Should().Be(RelationshipKindErrors.NotFound);
        (await handler.Handle(new ChangeRoleRulesCommand("AGENT_OF", 2) { From = [], To = [] }, Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(new ChangeRoleRulesCommand("AGENT_OF", 3) { From = ["SUPPLIER", " CUSTOMER"], To = [] }, Ct)).Value.Version.Should().Be(4);
        kind.Rules.From.Should().Equal("CUSTOMER", "SUPPLIER");
        Appended.Should().ContainSingle().Which.Action.Should().Be(AuditActions.RelationshipKindRulesChanged);
    }

    [Fact]
    public async Task La_regla_se_lee_con_su_turno_ya_tomado_y_se_guarda_antes_de_cederlo()
    {
        var isLocked = false;
        _kinds.Setup(k => k.LockRulesAsync("AGENT_OF", It.IsAny<CancellationToken>())).Callback(() => isLocked = true).ReturnsAsync(_turn.Object);
        _turn.Setup(t => t.DisposeAsync()).Callback(() => isLocked = false);
        _kinds.Setup(k => k.GetAsync("AGENT_OF", It.IsAny<CancellationToken>())).Callback(() => isLocked.Should().BeTrue()).ReturnsAsync(Kind());
        _kinds.Setup(k => k.GetFactsAsync(It.IsAny<RelationshipKind>(), It.IsAny<(RoleRules, DateOnly)>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new RoleRuleFacts(new Dictionary<string, bool>(), false));
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => isLocked.Should().BeTrue());

        var changed = await new ChangeRoleRulesCommandHandler(new RelationshipKindWriter(_kinds.Object, UnitOfWork.Object, Audit, _clock))
            .Handle(new ChangeRoleRulesCommand("AGENT_OF", 3) { From = [], To = [] }, Ct);

        changed.IsSuccess.Should().BeTrue();
        _turn.Verify(t => t.DisposeAsync(), Times.Once);
    }

    [Fact]
    public async Task El_impacto_contrasta_la_regla_actual_en_el_extremo_que_no_llega()
    {
        _kinds.Setup(k => k.GetAsync("AGENT_OF", It.IsAny<CancellationToken>())).ReturnsAsync(Kind());
        var store = new Mock<IRelationshipKindImpactReadStore>();
        ProposedRules? asked = null;
        store.Setup(s => s.GetAsync(It.IsAny<ProposedRules>(), It.IsAny<ImpactWindow>(), It.IsAny<CancellationToken>()))
            .Callback<ProposedRules, ImpactWindow, CancellationToken>((p, _, _) => asked = p).ReturnsAsync(new ImpactRows(4, 1, []) { AffectedRelationshipCount = 1, OtherTenantsRelationshipCount = 1 });

        var impact = (await new GetRoleRulesImpactQueryHandler(_kinds.Object, store.Object, _clock).Handle(new GetRoleRulesImpactQuery("AGENT_OF") { To = ["CUSTOMER"] }, Ct)).Value;

        (impact.RelationshipCount, impact.AffectedCount, impact.HasMore).Should().Be((4, 1, false));
        (impact.AffectedRelationshipCount, impact.OtherTenantsRelationshipCount).Should().Be((1, 1));
        (asked!.Rules.From.Count, asked.Rules.To.Single(), asked.Day).Should().Be((0, "CUSTOMER", Today));
    }
}
