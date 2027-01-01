namespace Mdm.Application.Test.ExternalReferences;

using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;
using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.ExternalReferences;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Test.Support;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>Vincular, desvincular y listar referencias externas, con puertos simulados (D-118).</summary>
public sealed class ExternalReferenceHandlersTest : HandlerFixture
{
    private static readonly Guid Party = Guid.NewGuid();
    private static readonly ExternalKey Key = new("SAP", null, "COMPANY", "1000");

    private readonly Mock<IExternalReferenceRepository> _references = new();
    private readonly Mock<IExternalReferenceReadStore> _store = new();
    private ReferenceFacts _facts;

    public ExternalReferenceHandlersTest()
    {
        var data = new ExternalSystemData("SAP", SystemOrigin.GROUP, true) { ObjectTypes = [new("COMPANY", "Empresa", true, ExternalObjectKinds.All)] };
        var system = ExternalSystem.Load(new ExternalSystemSnapshot(Guid.NewGuid(), "SAP", data, ExternalSystemStatus.Active) { Audit = AuditValueObject.Create("x").GetValue(), Version = 1 });
        _facts = new ReferenceFacts(system, new TargetState(Party, true), KeyTaken: false);
        _references.Setup(r => r.GetFactsAsync(It.IsAny<ExternalKey>(), It.IsAny<ReferenceTarget>(), It.IsAny<CancellationToken>())).ReturnsAsync(() => _facts);
        _store.Setup(s => s.ListAsync(It.IsAny<ReferenceFilter>(), It.IsAny<ReferenceWindow>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new ReferenceRows([], new ReferencePosition(PartySortKeys.Of(DateTimeOffset.UnixEpoch), Party), 0));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private ExternalReferenceWriter Writer => new(_references.Object, UnitOfWork.Object, Audit);

    private Task<Result<ExternalReferenceWritten>> LinkAsync(ExternalObjectKinds kind = ExternalObjectKinds.Party, ExternalKey? key = null) =>
        new LinkExternalReferenceCommandHandler(Writer).Handle(new LinkExternalReferenceCommand(key ?? Key, new ReferenceTarget(kind, Party)), Ct);

    private Task<Result<ExternalReferencePageDto>> ListAsync(ListExternalReferencesQuery query) => new ListExternalReferencesQueryHandler(_store.Object).Handle(query, Ct);

    private ExternalReference Stored(Guid? serviceId, SyncStatus? status = null)
    {
        var reference = ExternalReference.Load(new ExternalReferenceSnapshot(Guid.NewGuid(), Key, new ReferenceTarget(ExternalObjectKinds.Party, Party), status ?? SyncStatus.Linked)
        {
            Audit = AuditValueObject.Create("x").GetValue(),
            Version = 3,
        });
        _references.Setup(r => r.GetAsync(reference.ReferenceId, serviceId, It.IsAny<CancellationToken>())).ReturnsAsync(reference);
        return reference;
    }

    private Task<Result<ExternalReferenceWritten>> UnlinkAsync(Guid id, long version, Guid? serviceId = null) =>
        new UnlinkExternalReferenceCommandHandler(Writer).Handle(new UnlinkExternalReferenceCommand(id, version, "Motivo") { ServiceId = serviceId }, Ct);

    [Fact]
    public async Task Vincular_guarda_y_deja_su_asiento_sin_la_clave()
    {
        ExternalReference? added = null;
        _references.Setup(r => r.AddAsync(It.IsAny<ExternalReference>(), It.IsAny<CancellationToken>())).Callback<ExternalReference, CancellationToken>((r, _) => added = r);

        (await LinkAsync()).Value.Version.Should().Be(1);

        added!.PartyId.Should().Be(Party);
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.ExternalReferenceLinked, added.ReferenceId, null, ActorName, null));
    }

    [Fact]
    public async Task Un_dato_invalido_dice_su_campo_sin_leer_la_base()
    {
        var failed = await LinkAsync(key: Key with { SystemCode = string.Empty });

        failed.Error.Should().Be(ExternalReferenceErrors.Validation.SystemCodeRequired);
        failed.Details.Should().ContainSingle().Which.Value.Should().Be("systemCode");
        _references.Verify(r => r.GetFactsAsync(It.IsAny<ExternalKey>(), It.IsAny<ReferenceTarget>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task El_servicio_de_la_ruta_se_busca_antes_que_el_sistema_y_el_socio_del_cuerpo_despues()
    {
        _facts = new ReferenceFacts(null, null, KeyTaken: false);

        (await LinkAsync(ExternalObjectKinds.Service)).Error.Should().Be(ServiceErrors.NotFound);
        (await LinkAsync()).Error.Should().Be(ExternalReferenceErrors.SystemUnknown);
        Appended.Should().BeEmpty();
    }

    [Fact]
    public async Task Dos_a_la_vez_con_la_misma_clave_responden_que_ya_esta_en_uso()
    {
        UnitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DuplicateKeyConflictException(DuplicateKeyConflictException.ExternalReferenceKey));

        (await LinkAsync()).Error.Should().Be(ExternalReferenceErrors.KeyDuplicate);
    }

    [Fact]
    public async Task Desvincular_dice_que_no_existe_despues_la_version_y_despues_el_estado()
    {
        var (linked, unlinked, service) = (Stored(null), Stored(null, SyncStatus.Unlinked), Guid.NewGuid());

        (await UnlinkAsync(Guid.NewGuid(), 3)).Error.Should().Be(ExternalReferenceErrors.NotFound);
        (await UnlinkAsync(linked.ReferenceId, 3, service)).Error.Should().Be(ExternalReferenceErrors.NotFound, "no es de ese servicio");
        (await UnlinkAsync(unlinked.ReferenceId, 2)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await UnlinkAsync(unlinked.ReferenceId, 3)).Error.Should().Be(ExternalReferenceErrors.AlreadyUnlinked);
        Appended.Should().BeEmpty();

        (await UnlinkAsync(linked.ReferenceId, 3)).Value.Version.Should().Be(4);
        Appended.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.ExternalReferenceUnlinked, linked.ReferenceId, null, ActorName, "Motivo"));
    }

    [Fact]
    public async Task La_lista_exige_un_filtro_que_acote_y_un_objeto_completo()
    {
        (await ListAsync(new ListExternalReferencesQuery { SystemInstance = "PRD", ExternalObjectType = "COMPANY", MdmObjectType = "PARTY" })).Error
            .Should().Be(PartyListErrors.FilterRequired, "esos solo refinan");
        (await ListAsync(new ListExternalReferencesQuery { MdmObjectId = Party })).Error.Should().Be(ExternalReferenceErrors.Validation.MdmObjectFilterIncomplete);
        (await ListAsync(new ListExternalReferencesQuery { PartyId = Party, Limit = 10, Page = 1 })).Error.Should().Be(PartyListErrors.PaginationModeConflict);
        (await ListAsync(new ListExternalReferencesQuery { PartyId = Party, Limit = 201 })).Error.Should().Be(PartyListErrors.LimitOutOfRange);
        (await ListAsync(new ListExternalReferencesQuery { Reconciled = false })).IsSuccess.Should().BeTrue();
    }

    [Fact]
    public async Task Un_cursor_solo_sirve_con_los_filtros_de_su_consulta()
    {
        var first = (await ListAsync(new ListExternalReferencesQuery { PartyId = Party, Limit = 1 })).Value;
        first.HasMore.Should().BeTrue();

        (await ListAsync(new ListExternalReferencesQuery { PartyId = Party, Limit = 1, Cursor = first.NextCursor })).IsSuccess.Should().BeTrue();
        (await ListAsync(new ListExternalReferencesQuery { SystemCode = "SAP", Limit = 1, Cursor = first.NextCursor })).Error.Should().Be(PartyListErrors.CursorInvalid);
    }

    [Fact]
    public async Task Lo_que_no_esta_es_un_404()
    {
        (await new GetExternalReferenceQueryHandler(_store.Object).Handle(new GetExternalReferenceQuery(Party), Ct)).Error.Should().Be(ExternalReferenceErrors.NotFound);
        (await new ListServiceReferencesQueryHandler(_store.Object).Handle(new ListServiceReferencesQuery(Party), Ct)).Error.Should().Be(ServiceErrors.NotFound);
    }
}
