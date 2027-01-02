using System.Reflection;
using BeyondNetCode.Shell.Ddd;
using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;
using FluentAssertions;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Domain.Services;
using Mdm.Domain.Test.Parties;
using Mdm.Domain.Test.Services;

namespace Mdm.Domain.Test.Arquitectura;

/// <summary>D-091: los estados cambian según la tabla de la shell. A un estado sin fila, la shell le responde con una excepción.</summary>
public sealed class TransicionesTest
{
    private static readonly DateTimeOffset Now = new(2026, 12, 30, 10, 0, 0, TimeSpan.Zero);

    private static readonly List<Type> Roots = [.. typeof(Party).Assembly.GetTypes()
        .Where(t => t.BaseType is { IsGenericType: true } b && b.GetGenericTypeDefinition() == typeof(AggregateRoot<,>) && StatusOf(t) is not null)];

    private static Type? StatusOf(Type root) => root.GetProperty("Status", BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly)?.PropertyType;

    private static Dictionary<object, List<object>> TableOf(Type root) =>
        (Dictionary<object, List<object>>)root.GetField("Transitions", BindingFlags.NonPublic | BindingFlags.Static)!.GetValue(null)!;

    private static List<object> ValuesOf(Type status) =>
        [.. status.GetFields(BindingFlags.Public | BindingFlags.Static).Where(f => f.FieldType == status).Select(f => f.GetValue(null)!)];

    [Fact]
    public void Toda_raiz_con_estado_declara_una_fila_por_cada_uno()
    {
        Roots.Select(r => r.Name).Should().BeEquivalentTo("Party", "Location", "GeoPlace", "Succession", "GeoImport", "ExternalSystem", "Currency", "UnitOfMeasure", "ServiceCategory", "Service",
            "BusinessUnit", "PartyRelationship", "ExternalReference", "TaxCatalogEntry");
        foreach (var root in Roots)
        {
            TableOf(root).Keys.Should().Contain(ValuesOf(StatusOf(root)!), root.Name);
        }

        TableOf(typeof(Party)).Keys.Should().Contain(ValuesOf(typeof(PartyRoleStatus)));
        TableOf(typeof(Party)).Keys.Should().Contain(ValuesOf(typeof(AssignmentStatus)));
        TableOf(typeof(Party)).Keys.Should().Contain(ValuesOf(typeof(FillingSiteStatus)));
        TableOf(typeof(Party)).Keys.Should().Contain(ValuesOf(typeof(FillingZoneStatus)));
        TableOf(typeof(Service)).Keys.Should().Contain(ValuesOf(typeof(UsageStatus)));
    }

    [Fact]
    public void Ninguna_tabla_admite_quedarse_en_el_mismo_estado_ni_pasar_a_uno_sin_fila()
    {
        foreach (var table in Roots.Select(TableOf))
        {
            table.Where(row => row.Value.Contains(row.Key)).Should().BeEmpty();
            table.Keys.Should().Contain(table.Values.SelectMany(targets => targets).Distinct());
        }
    }

    [Theory]
    [InlineData("Active", PartyErrors.AlreadyActive, null, null)]
    [InlineData("Suspended", null, PartyErrors.AlreadySuspended, null)]
    [InlineData("Archived", PartyErrors.Archived, PartyErrors.Archived, PartyErrors.Archived)]
    [InlineData("Merged", PartyErrors.Merged, PartyErrors.Merged, PartyErrors.Merged)]
#pragma warning disable S107 // El estado y lo que responde a cada verbo.
    public void Un_socio_solo_cambia_como_dice_su_tabla(string from, string? activate, string? suspend, string? archive)
#pragma warning restore S107
    {
        Party At() => Party.Load(new PartySnapshot(Guid.NewGuid(), PartyType.ORGANIZATION, "P", new PartyNames("P", null), Named<PartyStatus>(from)) { Audit = Audit, Version = 1 });

        ErrorOf(At().Activate(PartyMother.Operation())).Should().Be(activate);
        ErrorOf(At().Suspend(PartyMother.Operation())).Should().Be(suspend);
        ErrorOf(At().Archive(PartyMother.Operation())).Should().Be(archive);
    }

    [Theory]
    [InlineData("Active", PartyErrors.RoleAlreadyActive, null, null)]
    [InlineData("Suspended", null, PartyErrors.RoleAlreadySuspended, null)]
    [InlineData("Terminated", PartyErrors.RoleTerminated, PartyErrors.RoleTerminated, PartyErrors.RoleTerminated)]
#pragma warning disable S107 // El estado y lo que responde a cada verbo.
    public void Un_rol_solo_cambia_como_dice_la_tabla_de_su_socio(string from, string? activate, string? suspend, string? terminate)
#pragma warning restore S107
    {
        var role = new PartyRole(Guid.NewGuid(), "CUSTOMER", Named<PartyRoleStatus>(from), new Validity(new DateOnly(2026, 1, 1), null), null);
        Party At() => Party.Load(new PartySnapshot(Guid.NewGuid(), PartyType.ORGANIZATION, "P", new PartyNames("P", null), PartyStatus.Active) { Audit = Audit, Version = 1, Roles = [role] });

        ErrorOf(At().ActivateRole(role.Id, PartyMother.Operation())).Should().Be(activate);
        ErrorOf(At().SuspendRole(role.Id, PartyMother.Operation())).Should().Be(suspend);
        ErrorOf(At().TerminateRole(role.Id, PartyMother.Today, PartyMother.Operation())).Should().Be(terminate);
    }

    [Theory]
    [InlineData("Draft", null, ServiceErrors.NotActive, ServiceErrors.NotBlocked, ServiceErrors.NotActive)]
    [InlineData("Active", ServiceErrors.NotDraft, null, ServiceErrors.NotBlocked, null)]
    [InlineData("Blocked", ServiceErrors.NotDraft, ServiceErrors.NotActive, null, null)]
    [InlineData("Discontinued", ServiceErrors.Discontinued, ServiceErrors.Discontinued, ServiceErrors.Discontinued, ServiceErrors.Discontinued)]
    [InlineData("Discarded", ServiceErrors.Discarded, ServiceErrors.Discarded, ServiceErrors.Discarded, ServiceErrors.Discarded)]
#pragma warning disable S107 // El estado y lo que responde a cada verbo.
    public void Un_servicio_solo_cambia_como_dice_su_tabla(string from, string? discard, string? block, string? unblock, string? discontinue)
#pragma warning restore S107
    {
        Service At() => ServiceMother.In(Named<ServiceStatus>(from));
        var operation = ServiceMother.By("bruno");

        ErrorOf(At().Discard(null, operation)).Should().Be(discard);
        ErrorOf(At().Block(null, operation)).Should().Be(block);
        ErrorOf(At().Unblock(null, operation)).Should().Be(unblock);
        ErrorOf(At().Discontinue("Ya no se presta", operation)).Should().Be(discontinue);
    }

    [Theory]
    [InlineData("Received", GeoImportErrors.NotReady)]
    [InlineData("Parsing", GeoImportErrors.NotReady)]
    [InlineData("ReadyForReview", null)]
    [InlineData("Failed", GeoImportErrors.NotReady)]
    [InlineData("Approved", GeoImportErrors.AlreadyDecided)]
    [InlineData("Applying", GeoImportErrors.AlreadyDecided)]
    [InlineData("Applied", GeoImportErrors.AlreadyDecided)]
    [InlineData("AppliedWithErrors", GeoImportErrors.AlreadyDecided)]
    [InlineData("Rejected", GeoImportErrors.AlreadyDecided)]
    public void Un_lote_solo_se_decide_en_revision(string from, string? error)
    {
        GeoImport At() => GeoImport.Load(new GeoImportState(Guid.NewGuid(), Named<ImportStatus>(from), "ana", 1));
        var resolution = new ImportResolution("bruno", Now, "Revisado");

        ErrorOf(At().Approve(resolution, isStale: false)).Should().Be(error);
        ErrorOf(At().Reject(resolution)).Should().Be(error);
        ErrorOf(At().RecordDecisions(0)).Should().Be(error);
    }

    /// <summary>D-092: lo que avanza el procesador. Repetir el paso en que se cortó vale; cualquier otro salto es un error de programación.</summary>
    [Theory]
    [InlineData("Received", "StartComparing")]
    [InlineData("Parsing", "StartComparing", "FinishComparing", "FailComparing")]
    [InlineData("ReadyForReview")]
    [InlineData("Failed")]
    [InlineData("Approved", "StartApplying")]
    [InlineData("Applying", "StartApplying", "RecordApplied", "FinishApplying")]
    [InlineData("Applied")]
    [InlineData("AppliedWithErrors")]
    [InlineData("Rejected")]
    public void El_procesador_solo_avanza_un_lote_como_dice_su_tabla(string from, params string[] allowed)
    {
        var steps = new Dictionary<string, Action<GeoImport>>
        {
            ["StartComparing"] = i => i.StartComparing(),
            ["FinishComparing"] = i => i.FinishComparing(1),
            ["FailComparing"] = i => i.FailComparing("Ilegible"),
            ["StartApplying"] = i => i.StartApplying(),
            ["RecordApplied"] = i => i.RecordApplied(1, 0),
            ["FinishApplying"] = i => i.FinishApplying(),
        };

        foreach (var (name, step) in steps)
        {
            var import = GeoImport.Load(new GeoImportState(Guid.NewGuid(), Named<ImportStatus>(from), "ana", 1));
            var act = () => step(import);
            if (allowed.Contains(name))
            {
                act.Should().NotThrow(name);
                import.Version.Should().Be(2, name);
            }
            else
            {
                act.Should().Throw<InvalidOperationException>(name);
                import.State.Should().Match<GeoImportState>(s => s.Version == 1 && s.Status.Name == from, name);
            }
        }
    }

    [Theory]
    [InlineData("Proposed", null, false)]
    [InlineData("Approved", SuccessionErrors.AlreadyDecided, true)]
    [InlineData("Applied", SuccessionErrors.AlreadyDecided, false)]
    [InlineData("Rejected", SuccessionErrors.AlreadyDecided, false)]
    public void Una_sucesion_se_decide_una_vez_y_solo_se_aplica_aprobada(string from, string? error, bool isApplicable)
    {
        var participant = new SuccessionParticipant(Guid.NewGuid(), Guid.NewGuid(), ParticipantRole.Subject) { NewOfficialName = "Nuevo" };
        Succession At() => Succession.Load(new SuccessionState(Guid.NewGuid(), SuccessionType.Rename, Named<SuccessionStatus>(from), 1)
        {
            LegalAct = "Ley 1",
            EffectiveOn = new DateOnly(2027, 1, 1),
            ProposedBy = "ana",
            Participants = [participant],
        });
        var succession = At();
        var apply = () => succession.MarkApplied(participant.Id, Now);

        ErrorOf(At().Reject(new SuccessionDecision("bruno", Now, "No procede"))).Should().Be(error);
        if (isApplicable)
        {
            apply.Should().NotThrow();
            succession.Status.Should().Be(SuccessionStatus.Applied);
        }
        else
        {
            apply.Should().Throw<InvalidOperationException>();
            succession.Version.Should().Be(1);
        }
    }

    private static AuditProps Audit => AuditValueObject.Create("ana").GetValue();

    private static T Named<T>(string name) where T : DomainEnumeration => DomainEnumeration.GetAll<T>().Single(e => e.Name == name);

    private static string? ErrorOf(Result result) => result.IsFailure ? result.Error : null;
}
