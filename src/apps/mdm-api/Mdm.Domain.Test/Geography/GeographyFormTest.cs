namespace Mdm.Domain.Test.Geography;

using FluentAssertions;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Imports;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.PostalZones;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;

/// <summary>D-089: los agregados de Geografía y la empresa del tenant rechazan por sí mismos un dato mal escrito, antes que cualquier otra regla.</summary>
public sealed class GeographyFormTest
{
    private static readonly DateOnly Day = new(2026, 12, 30);
    private static readonly DateTimeOffset Now = new(2026, 12, 30, 10, 0, 0, TimeSpan.Zero);
    private static readonly Guid Place = Guid.NewGuid();
    private static readonly SuccessionFacts NoFacts = new(new Dictionary<Guid, PlaceFacts>(), null);

    private static PostalZoneState Zone => new(Guid.NewGuid(), "PE", "15074", 0) { ValidFrom = Day, SourceCode = "ORG" };

    private static SuccessionState Rename => new(Guid.NewGuid(), SuccessionType.Rename, SuccessionStatus.Proposed, 0)
    {
        LegalAct = "Ley 1",
        EffectiveOn = Day,
        ProposedBy = "ana",
        ProposedAt = Now,
        Participants = [Subject with { NewOfficialName = "Nuevo" }],
    };

    private static SuccessionParticipant Subject => new(Guid.NewGuid(), Place, ParticipantRole.Subject);

    private static PlaceNameEntry Name => new(Guid.NewGuid(), "Miraflores", "es", PlaceNameKind.Alternative) { SourceCode = "ORG" };

    private static string Long(int length) => new('a', length);

    public static TheoryData<string, PostalZoneState> Zonas_mal_escritas() => new()
    {
        { PartyErrors.Validation.CountryCodeInvalid, Zone with { CountryCode = "pe" } },
        { PostalZoneErrors.CodeInvalid, new PostalZoneState(Guid.NewGuid(), "PE", " ", 0) { ValidFrom = Day, SourceCode = "ORG" } },
        { PostalZoneErrors.CodeInvalid, Zone with { Code = Long(21) } },
        { PostalZoneErrors.PlacesInvalid, Zone with { PlaceIds = [Place, Place] } },
        { PostalZoneErrors.PlacesInvalid, Zone with { PlaceIds = [.. Enumerable.Range(0, 501).Select(_ => Guid.NewGuid())] } },
        { DomainErrors.Validation.SourceCodeInvalid, Zone with { SourceCode = " " } },
        { DomainErrors.Validation.SourceVersionInvalid, Zone with { SourceVersion = Long(51) } },
        { DomainErrors.Validation.ValidToBeforeValidFrom, Zone with { ValidTo = Day.AddDays(-1) } },
    };

    [Theory]
    [MemberData(nameof(Zonas_mal_escritas))]
    public void Una_zona_mal_escrita_no_se_registra_aunque_el_pais_no_use_codigos(string error, PostalZoneState draft) =>
        PostalZone.Register(draft, null, []).Error.Should().Be(error);

    [Fact]
    public void Unos_lugares_repetidos_se_rechazan_antes_de_mirar_si_la_zona_vencio()
    {
        var zone = PostalZone.Load(Zone with { ValidTo = Day, Version = 2 });

        zone.ReplacePlaces([Place, Place], []).Error.Should().Be(PostalZoneErrors.PlacesInvalid);
        zone.State.Version.Should().Be(2);
    }

    public static TheoryData<string, SuccessionState> Sucesiones_mal_escritas() => new()
    {
        { SuccessionErrors.LegalActInvalid, Rename with { LegalAct = " " } },
        { SuccessionErrors.LegalActInvalid, Rename with { LegalAct = Long(301) } },
        { SuccessionErrors.EffectiveOnRequired, Rename with { EffectiveOn = default } },
        { SuccessionErrors.NoteTooLong, Rename with { Note = Long(501) } },
        { DomainErrors.Validation.ActorRequired, Rename with { ProposedBy = " " } },
        { SuccessionErrors.ParticipantsCountInvalid, Rename with { Participants = [] } },
        { SuccessionErrors.ParticipantsCountInvalid, Rename with { Participants = [.. Enumerable.Repeat(Subject, 51)] } },
        { PlaceNameErrors.NameInvalid, Rename with { Participants = [Subject with { NewOfficialName = " " }] } },
        { SuccessionErrors.CodeInvalidFormat, Rename with { Participants = [Subject with { NewCode = new("UBIGEO-INEI", " ") }] } },
    };

    [Theory]
    [MemberData(nameof(Sucesiones_mal_escritas))]
    public void Una_sucesion_mal_escrita_no_se_propone_aunque_sus_lugares_no_existan(string error, SuccessionState draft) =>
        Succession.Propose(draft, NoFacts).Error.Should().Be(error);

    [Fact]
    public void Decidir_una_sucesion_exige_quien_y_rechazarla_ademas_por_que()
    {
        var succession = Succession.Load(Rename with { Version = 1 });

        succession.Approve(new SuccessionDecision(" ", Now, null), NoFacts).Error.Should().Be(DomainErrors.Validation.ActorRequired);
        succession.Approve(new SuccessionDecision("bruno", Now, Long(501)), NoFacts).Error.Should().Be(DomainErrors.Validation.ReasonTooLong);
        succession.Reject(new SuccessionDecision("bruno", Now, null)).Error.Should().Be(DomainErrors.Validation.ReasonRequired);
        (succession.Version, succession.Status).Should().Be((1, SuccessionStatus.Proposed));
    }

    [Fact]
    public void Decidir_un_lote_exige_quien_y_rechazarlo_ademas_por_que()
    {
        var batch = GeoImport.Load(new GeoImportState(Guid.NewGuid(), ImportStatus.ReadyForReview, "ana", 4));

        batch.Approve(new ImportResolution(Long(101), Now, null), isStale: false).Error.Should().Be(DomainErrors.Validation.ActorTooLong);
        batch.Approve(new ImportResolution("bruno", Now, Long(501)), isStale: false).Error.Should().Be(DomainErrors.Validation.ReasonTooLong);
        batch.Reject(new ImportResolution("bruno", Now, " ")).Error.Should().Be(DomainErrors.Validation.ReasonRequired);
        (batch.Version, batch.Status).Should().Be((4, ImportStatus.ReadyForReview));
    }

    public static TheoryData<string, PlaceNameEntry> Nombres_mal_escritos() => new()
    {
        { PlaceNameErrors.NameInvalid, Name with { Name = " " } },
        { PlaceNameErrors.LanguageInvalid, Name with { LanguageCode = "ES" } },
        { PlaceNameErrors.KindInvalid, Name with { Kind = PlaceNameKind.Official } },
        { DomainErrors.Validation.SourceCodeInvalid, Name with { SourceCode = "" } },
        { DomainErrors.Validation.SourceVersionInvalid, Name with { SourceVersion = Long(51) } },
        { PlaceNameErrors.ValidToInvalid, Name with { ValidFrom = Day, ValidTo = Day.AddDays(-1) } },
    };

    [Theory]
    [MemberData(nameof(Nombres_mal_escritos))]
    public void Un_nombre_mal_escrito_no_se_anade_ni_a_un_lugar_historico(string error, PlaceNameEntry entry)
    {
        var names = PlaceNames.Load(new PlaceNamesState(Place, PlaceType.Locality, PlaceStatus.Historical, 3) { OfficialName = "Lima" });

        names.Add(entry).Error.Should().Be(error);
        names.Correct("ES", "Lima", Day).Error.Should().Be(PlaceNameErrors.LanguageInvalid);
        names.Correct("es", " ", Day).Error.Should().Be(PlaceNameErrors.NameInvalid);
        names.Rename(Long(201), Day).Error.Should().Be(PlaceNameErrors.NameInvalid);
        names.Version.Should().Be(3);
    }

    /// <summary>Un dato antiguo que hoy no valdría no impide leerlo ni cambiar otra cosa.</summary>
    [Fact]
    public void Lo_ya_guardado_se_lee_y_se_cambia_aunque_hoy_no_se_admitiera()
    {
        var zone = PostalZone.Load(Zone with { SourceVersion = Long(60), Version = 7 });

        zone.Expire(Day).IsSuccess.Should().BeTrue();
        (zone.State.SourceVersion, zone.State.ValidTo, zone.State.Version).Should().Be((Long(60), Day, 8));
    }

    [Fact]
    public void La_empresa_del_tenant_exige_saber_quien_la_vincula()
    {
        var nobody = ActorId.Create(" ");

        TenantCompany.Link(null, Day, Now, nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
        TenantCompany.Load(Guid.NewGuid(), 1, AuditMother("ana")).Change(null, Day, nobody).Error.Should().Be(DomainErrors.Validation.ActorRequired);
    }

    private static BeyondNetCode.Shell.Ddd.ValueObjects.Audit.AuditProps AuditMother(string actor) =>
        BeyondNetCode.Shell.Ddd.ValueObjects.Audit.AuditValueObject.Create(actor).GetValue();
}
