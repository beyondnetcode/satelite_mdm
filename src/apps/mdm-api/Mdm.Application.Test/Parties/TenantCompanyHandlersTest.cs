namespace Mdm.Application.Test.Parties;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.Commands;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;
using BeyondNetCode.Shell.Ddd.ValueObjects.Audit;

/// <summary>Orden de los errores, persistencia y auditoría de la empresa del tenant (D-080), con puertos simulados.</summary>
public sealed class TenantCompanyHandlersTest
{
    private static readonly DateOnly Today = new(2026, 6, 14);

    private readonly Mock<ITenantCompanyRepository> _companies = new();
    private readonly Mock<IPartyRepository> _parties = new();
    private readonly Mock<IUnitOfWork> _unitOfWork = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<TimeProvider> _clock = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly LinkTenantCompanyCommandHandler _link;
    private readonly UnlinkTenantCompanyCommandHandler _unlink;

    public TenantCompanyHandlersTest()
    {
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        _user.SetupGet(u => u.ActorId).Returns("ana");
        // Las 02:00 UTC del día 15 son todavía el 14 en Lima.
        _clock.Setup(c => c.GetUtcNow()).Returns(new DateTimeOffset(2026, 6, 15, 2, 0, 0, TimeSpan.Zero));
        var audit = new RequestAudit(_user.Object, trail.Object);
        _link = new LinkTenantCompanyCommandHandler(_companies.Object, _parties.Object, _unitOfWork.Object, audit, _clock.Object);
        _unlink = new UnlinkTenantCompanyCommandHandler(_companies.Object, _unitOfWork.Object, audit);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    /// <summary>Una organización con ese rol desde hoy, que el repositorio encuentra.</summary>
    private Guid Stored(string role = RoleType.InternalCompany)
    {
        var party = Party.Load(new PartySnapshot(Guid.NewGuid(), PartyType.ORGANIZATION, "E", new PartyNames("Empresa", null), PartyStatus.Active)
        {
            Audit = AuditValueObject.Create("ana").GetValue(),
            Version = 1,
            Identifiers = [],
            Roles = [new PartyRole(Guid.NewGuid(), role, PartyRoleStatus.Active, new Validity(Today, null), null)],
            Classifications = [],
            Establishments = [],
        });
        _parties.Setup(p => p.GetAsync(party.PartyId, It.IsAny<CancellationToken>())).ReturnsAsync(party);
        return party.PartyId;
    }

    private void Linked(Guid partyId, long version) => _companies.Setup(c => c.GetAsync(It.IsAny<CancellationToken>()))
        .ReturnsAsync(TenantCompany.Load(partyId, version, AuditValueObject.Create("ana").GetValue()));

    private void NothingSaved()
    {
        _unitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        _audit.Should().BeEmpty();
    }

    [Fact]
    public async Task El_primer_vinculo_se_crea_y_deja_su_asiento()
    {
        var id = Stored();

        (await _link.Handle(new LinkTenantCompanyCommand(id, null), Ct)).Value.Should().Be(new TenantCompanyLinked(id, _clock.Object.GetUtcNow().ToUnixTimeMilliseconds(), Created: true));

        _companies.Verify(c => c.AddAsync(It.Is<TenantCompany>(t => t.PartyId == id), It.IsAny<CancellationToken>()), Times.Once);
        _audit.Should().Equal(new AuditEntry(AuditActions.TenantCompanyLinked, id, null, "ana", null));
    }

    [Fact]
    public async Task Cambiar_de_empresa_deja_un_asiento_en_la_historia_de_cada_socio()
    {
        var (old, id) = (Guid.NewGuid(), Stored());
        Linked(old, 4);

        (await _link.Handle(new LinkTenantCompanyCommand(id, 4), Ct)).Value.Should().Be(new TenantCompanyLinked(id, 5, Created: false));

        _companies.Verify(c => c.UpdateAsync(It.Is<TenantCompany>(t => t.PersistedVersion == 4), It.IsAny<CancellationToken>()), Times.Once);
        _audit.Select(a => (a.Action, a.OrganizationId)).Should()
            .Equal((AuditActions.TenantCompanyUnlinked, old), (AuditActions.TenantCompanyLinked, id));
    }

    [Theory]
    [InlineData(null)]
    [InlineData(3L)]
    public async Task Con_otra_version_no_se_guarda_nada_aunque_el_socio_tampoco_valga(long? expected)
    {
        Linked(Guid.NewGuid(), 4);

        (await _link.Handle(new LinkTenantCompanyCommand(Guid.NewGuid(), expected), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);

        NothingSaved();
    }

    [Fact]
    public async Task Un_socio_que_no_existe_o_no_es_empresa_del_grupo_se_rechaza_sin_guardar()
    {
        (await _link.Handle(new LinkTenantCompanyCommand(Guid.NewGuid(), null), Ct)).Error.Should().Be(PartyErrors.TenantCompanyPartyNotFound);
        (await _link.Handle(new LinkTenantCompanyCommand(Stored("CUSTOMER"), null), Ct)).Error.Should().Be(PartyErrors.TenantCompanyPartyNotEligible);

        NothingSaved();
    }

    [Fact]
    public async Task Dos_primeros_vinculos_a_la_vez_son_un_cambio_de_version()
    {
        _unitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DuplicateKeyConflictException(DuplicateKeyConflictException.TenantCompany));

        (await _link.Handle(new LinkTenantCompanyCommand(Stored(), null), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
    }

    [Fact]
    public async Task Quitar_el_vinculo_exige_que_exista_y_su_version_y_guarda_el_motivo()
    {
        (await _unlink.Handle(new UnlinkTenantCompanyCommand(1), Ct)).Error.Should().Be(PartyErrors.TenantCompanyNotFound);
        var id = Guid.NewGuid();
        Linked(id, 2);
        (await _unlink.Handle(new UnlinkTenantCompanyCommand(1), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        NothingSaved();

        (await _unlink.Handle(new UnlinkTenantCompanyCommand(2, " Error de carga "), Ct)).IsSuccess.Should().BeTrue();

        _companies.Verify(c => c.RemoveAsync(It.Is<TenantCompany>(t => t.PartyId == id), It.IsAny<CancellationToken>()), Times.Once);
        _audit.Should().Equal(new AuditEntry(AuditActions.TenantCompanyUnlinked, id, null, "ana", "Error de carga"));
    }

    [Fact]
    public async Task Sin_usuario_no_se_escribe()
    {
        _user.SetupGet(u => u.ActorId).Returns((string?)null);

        (await _link.Handle(new LinkTenantCompanyCommand(Stored(), null), Ct)).IsFailure.Should().BeTrue();
        (await _unlink.Handle(new UnlinkTenantCompanyCommand(1), Ct)).IsFailure.Should().BeTrue();

        NothingSaved();
    }

    [Fact]
    public async Task La_lectura_usa_el_dia_de_Lima()
    {
        var store = new Mock<ITenantCompanyReadStore>();
        var dto = new TenantCompanyDto(Guid.NewGuid());
        store.Setup(s => s.GetAsync(Today, It.IsAny<CancellationToken>())).ReturnsAsync(dto);

        (await new GetTenantCompanyQueryHandler(store.Object, _clock.Object).Handle(new GetTenantCompanyQuery(), Ct)).Value.Should().Be(dto);
    }

    [Fact]
    public void La_forma_de_la_peticion_se_valida_antes()
    {
        new LinkTenantCompanyCommandValidator().Validate(new LinkTenantCompanyCommand(Guid.Empty, 0)).Errors.Select(e => e.ErrorMessage)
            .Should().Equal(DomainErrors.Validation.IdRequired, ApplicationErrors.Validation.ExpectedVersionInvalid);
        new LinkTenantCompanyCommandValidator().Validate(new LinkTenantCompanyCommand(Guid.NewGuid(), null)).IsValid.Should().BeTrue();
        new UnlinkTenantCompanyCommandValidator().Validate(new UnlinkTenantCompanyCommand(0)).IsValid.Should().BeFalse();
    }
}
