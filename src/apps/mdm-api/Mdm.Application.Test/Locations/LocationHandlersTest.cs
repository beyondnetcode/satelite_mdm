namespace Mdm.Application.Test.Locations;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Locations;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.Commands;
using Mdm.Application.Locations.DTOs;
using Mdm.Application.Locations.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.ExternalSystems;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Escrituras y lecturas de la ubicación, con puertos simulados.</summary>
public sealed class LocationHandlersTest
{
    private static readonly DateOnly Today = new(2026, 6, 14);
    private static readonly DateTimeOffset Now = new(2026, 6, 15, 2, 0, 0, TimeSpan.Zero);

    private static readonly LocationInput Yard = new(" Patio Ventanilla ", "CONTAINER_YARD", "PE")
    {
        Point = new GeoPointInput(-11.87654321m, -77.1m, "Exact", "Manual"),
    };

    private readonly Mock<ILocationRepository> _locations = new();
    private readonly Mock<ILocationReadStore> _store = new();
    private readonly Mock<IUnitOfWork> _unitOfWork = new();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<TimeProvider> _clock = new();
    private readonly List<AuditEntry> _audit = [];
    private readonly Mock<IAsyncDisposable> _turn = new();
    private readonly List<string> _steps = [];
    private readonly LocationWriter _writer;

    public LocationHandlersTest()
    {
        var trail = new Mock<IAuditTrail>();
        trail.Setup(a => a.Append(It.IsAny<AuditEntry>())).Callback<AuditEntry>(_audit.Add);
        _user.SetupGet(u => u.ActorId).Returns("ana");
        _clock.Setup(c => c.GetUtcNow()).Returns(Now);
        var addresses = new Mock<IAddressReadStore>();
        addresses.Setup(a => a.DescribeAsync(It.IsAny<AddressLookup>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AddressGeography(true, AddressFormat.Generic, null, IsAddressLevel: false));
        _locations.Setup(l => l.GetCatalogsAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(new LocationCatalogs(new HashSet<string> { "CONTAINER_YARD" }, new HashSet<string> { "PE" }));
        _locations.Setup(l => l.ChainOfAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>())).ReturnsAsync([]);
        _locations.Setup(l => l.LockIdentifiersAsync(It.IsAny<CancellationToken>())).Callback(() => _steps.Add("retener")).ReturnsAsync(_turn.Object);
        _turn.Setup(t => t.DisposeAsync()).Callback(() => _steps.Add("soltar"));
        _writer = new LocationWriter(_locations.Object, addresses.Object, _unitOfWork.Object, new RequestAudit(_user.Object, trail.Object), new(_clock.Object));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<Location> StoredAsync(LocationInput? data = null)
    {
        Location? location = null;
        _locations.Setup(l => l.AddAsync(It.IsAny<Location>(), It.IsAny<CancellationToken>())).Callback<Location, CancellationToken>((added, _) => location = added);
        (await new RegisterLocationCommandHandler(_writer).Handle(new RegisterLocationCommand("yd 1", data ?? Yard), Ct)).IsSuccess.Should().BeTrue();
        _locations.Setup(l => l.GetAsync(location!.LocationId, It.IsAny<CancellationToken>())).ReturnsAsync(location);
        return location!;
    }

    [Fact]
    public async Task El_alta_normaliza_usa_el_dia_de_Lima_y_deja_su_asiento()
    {
        var location = await StoredAsync();

        location.Data.Name.Should().Be("Patio Ventanilla");
        location.Data.Validity.Should().Be(new Validity(Today, null));
        location.Data.Point.Should().Match<GeoPoint>(p => p.Latitude == -11.8765432m && p.CapturedAt == Now);
        _audit.Should().ContainSingle().Which.Should().Be(new AuditEntry(AuditActions.LocationRegistered, location.LocationId, null, "ana", null));
    }

    [Theory]
    [InlineData(DuplicateKeyConflictException.LocationCode, LocationErrors.CodeNotUnique)]
    [InlineData(DuplicateKeyConflictException.LocationIdentifier, LocationErrors.IdentifierDuplicate)]
    public async Task Una_carrera_de_unicidad_se_traduce_al_mismo_codigo(string constraint, string error)
    {
        _unitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).ThrowsAsync(new DuplicateKeyConflictException(constraint));

        (await new RegisterLocationCommandHandler(_writer).Handle(new RegisterLocationCommand("X", Yard), Ct)).Error.Should().Be(error);
    }

    [Fact]
    public async Task Primero_la_existencia_despues_la_version_y_al_final_las_reglas()
    {
        var location = await StoredAsync();
        var handler = new SetLocationActiveCommandHandler(_writer);

        (await handler.Handle(new SetLocationActiveCommand(Guid.NewGuid(), 9, true), Ct)).Error.Should().Be(LocationErrors.NotFound);
        (await handler.Handle(new SetLocationActiveCommand(location.LocationId, 9, true), Ct)).Error.Should().Be(ApplicationErrors.VersionMismatch);
        (await handler.Handle(new SetLocationActiveCommand(location.LocationId, 1, true), Ct)).Error.Should().Be(LocationErrors.AlreadyActive);
        (await new EndLocationIdentifierCommandHandler(_writer).Handle(new EndLocationIdentifierCommand(location.LocationId, 9, Guid.NewGuid()), Ct))
            .Error.Should().Be(LocationErrors.NotFound);
        _user.SetupGet(u => u.ActorId).Returns((string?)null);
        (await handler.Handle(new SetLocationActiveCommand(location.LocationId, 1, false), Ct)).Error.Should().Be(ApplicationErrors.UserRequired);
        (await new RegisterLocationCommandHandler(_writer).Handle(new RegisterLocationCommand("X", Yard), Ct)).Error.Should().Be(ApplicationErrors.UserRequired);
        _locations.Verify(l => l.UpdateAsync(It.IsAny<Location>(), It.IsAny<CancellationToken>()), Times.Never);
        _audit.Should().ContainSingle("solo la del alta");
    }

    [Fact]
    public async Task Corregir_sin_fecha_de_inicio_conserva_la_que_tenia()
    {
        var location = await StoredAsync(Yard with { ValidFrom = new DateOnly(2020, 1, 1) });
        var handler = new ChangeLocationCommandHandler(_writer);

        (await handler.Handle(new ChangeLocationCommand(location.LocationId, 1, Yard with { ValidTo = new DateOnly(2019, 1, 1) }), Ct))
            .Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        (await handler.Handle(new ChangeLocationCommand(location.LocationId, 1, Yard with { Name = "Patio 2" }), Ct)).Value.Version.Should().Be(2);

        location.Data.Validity.From.Should().Be(new DateOnly(2020, 1, 1));
        location.Data.Name.Should().Be("Patio 2");
    }

    [Fact]
    public async Task Un_identificador_se_anade_y_se_termina_con_su_asiento()
    {
        var location = await StoredAsync();
        var add = new AddLocationIdentifierCommandHandler(_writer);
        var key = new LocationIdentifierKey("INTERNAL", "A-1", null);

        var added = await add.Handle(new AddLocationIdentifierCommand(location.LocationId, 1, new LocationIdentifierInput("INTERNAL", " A-1 ")), Ct);
        _locations.Setup(l => l.IdentifierExistsAsync(key, It.IsAny<Validity>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        (await add.Handle(new AddLocationIdentifierCommand(location.LocationId, 2, new LocationIdentifierInput("INTERNAL", "A-1")), Ct))
            .Error.Should().Be(LocationErrors.IdentifierDuplicate);
        var end = new EndLocationIdentifierCommandHandler(_writer);
        (await end.Handle(new EndLocationIdentifierCommand(location.LocationId, 2, added.Value.Id) { ValidTo = Today.AddDays(-1) }, Ct))
            .Error.Should().Be(PartyErrors.Validation.ValidToBeforeValidFrom);
        (await end.Handle(new EndLocationIdentifierCommand(location.LocationId, 2, added.Value.Id) { Reason = "baja" }, Ct)).Value.Version.Should().Be(3);

        location.Identifiers.Single().Should().Be(new LocationIdentifier(added.Value.Id, key, new Validity(Today, Today)));
        _audit.Skip(1).Should().Equal(
            new AuditEntry(AuditActions.LocationIdentifierAdded, location.LocationId, added.Value.Id, "ana", null),
            new AuditEntry(AuditActions.LocationIdentifierEnded, location.LocationId, added.Value.Id, "ana", "baja"));
    }

    /// <summary>D-130: entre buscar uno igual y guardar el nuevo, nadie más añade identificadores en el tenant; las demás escrituras no esperan.</summary>
    [Fact]
    public async Task Solo_el_alta_de_un_identificador_retiene_las_demas_y_hasta_guardar()
    {
        var location = await StoredAsync();
        _locations.Setup(l => l.IdentifierExistsAsync(It.IsAny<LocationIdentifierKey>(), It.IsAny<Validity>(), It.IsAny<CancellationToken>()))
            .Callback(() => _steps.Add("buscar")).ReturnsAsync(false);
        _unitOfWork.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>())).Callback(() => _steps.Add("guardar")).Returns(Task.CompletedTask);

        (await new AddLocationIdentifierCommandHandler(_writer).Handle(
            new AddLocationIdentifierCommand(location.LocationId, 1, new LocationIdentifierInput("INTERNAL", "A-1")), Ct)).IsSuccess.Should().BeTrue();
        (await new SetLocationActiveCommandHandler(_writer).Handle(new SetLocationActiveCommand(location.LocationId, 2, false), Ct)).IsSuccess.Should().BeTrue();

        _steps.Should().Equal("retener", "buscar", "guardar", "soltar", "guardar");
    }

    [Fact]
    public async Task Un_codigo_de_ERP_pregunta_por_su_sistema()
    {
        var location = await StoredAsync();
        var erp = Guid.NewGuid();
        var add = new AddLocationIdentifierCommandHandler(_writer);
        var command = new AddLocationIdentifierCommand(location.LocationId, 1, new LocationIdentifierInput("ERP", "PLT-1", erp));

        (await add.Handle(command, Ct)).Error.Should().Be(ExternalReferenceErrors.SystemUnknown);
        _locations.Setup(l => l.FindExternalSystemAsync(erp, It.IsAny<CancellationToken>())).ReturnsAsync(new ExternalSystemState(true, true));
        (await add.Handle(command, Ct)).IsSuccess.Should().BeTrue();
    }

    public static TheoryData<LocationInput, string> InvalidInputs => new()
    {
        { Yard with { Name = " " }, DomainErrors.Validation.NameRequired },
        { Yard with { LocationTypeCode = null }, LocationErrors.Validation.TypeCodeRequired },
        { Yard with { CountryCode = "Perú" }, PartyErrors.Validation.CountryCodeInvalid },
        { Yard with { GeoPlaceId = Guid.Empty }, AddressErrors.Validation.GeoPlaceIdInvalid },
        { Yard with { ParentLocationId = Guid.Empty }, LocationErrors.Validation.ParentIdInvalid },
        { Yard with { ValidTo = Today.AddDays(-1) }, PartyErrors.Validation.ValidToBeforeValidFrom },
        { Yard with { Address = new LocationAddressInput(null) }, AddressErrors.Validation.Line1Required },
        { Yard with { Point = Yard.Point! with { Latitude = 90.1m } }, LocationErrors.Validation.LatitudeInvalid },
        { Yard with { Point = Yard.Point! with { Longitude = null } }, LocationErrors.Validation.LongitudeInvalid },
        { Yard with { Point = Yard.Point! with { ElevationMeters = 9001 } }, LocationErrors.Validation.ElevationInvalid },
        { Yard with { Point = Yard.Point! with { Precision = "Roof" } }, LocationErrors.Validation.PrecisionInvalid },
        { Yard with { Point = Yard.Point! with { Source = null } }, LocationErrors.Validation.PointSourceInvalid },
        { Yard with { Point = Yard.Point! with { CapturedAt = Now.AddHours(1) } }, LocationErrors.Validation.CapturedAtInvalid },
        { Yard with { GeoPlaceId = null, Address = null, Point = null }, LocationErrors.Validation.PositionRequired },
    };

    [Theory]
    [MemberData(nameof(InvalidInputs), DisableDiscoveryEnumeration = true)]
    public void Cada_dato_con_mala_forma_tiene_su_codigo(LocationInput input, string error) =>
        new RegisterLocationCommandValidator(new(_clock.Object)).Validate(new RegisterLocationCommand("X", input)).Errors.Select(e => e.ErrorMessage).Should().Contain(error);

    [Fact]
    public void Un_identificador_exige_esquema_conocido_y_valor()
    {
        IEnumerable<string> Errors(LocationIdentifierInput input) =>
            new AddLocationIdentifierCommandValidator(new(_clock.Object)).Validate(new AddLocationIdentifierCommand(Guid.NewGuid(), 1, input)).Errors.Select(e => e.ErrorMessage);

        Errors(new LocationIdentifierInput("X", null)).Should().Equal(LocationErrors.Validation.SchemeInvalid);
        Errors(new LocationIdentifierInput("INTERNAL", " ")).Should().Equal(PartyErrors.Validation.IdentifierValueRequired);
        Errors(new LocationIdentifierInput("INTERNAL", "1") { ValidTo = Today.AddDays(-1) }).Should().Equal(PartyErrors.Validation.ValidToBeforeValidFrom);
        Errors(new LocationIdentifierInput("ERP", "1", Guid.Empty)).Should().Equal(LocationErrors.Validation.ExternalSystemIdInvalid);
        Errors(new LocationIdentifierInput("GLN", "4006381333931")).Should().BeEmpty();

        // Lo que ya solo comprobaba el dominio responde también antes de leer la base.
        Errors(new LocationIdentifierInput("GLN", "4006381333932")).Should().Equal(LocationErrors.Validation.GlnInvalid);
        Errors(new LocationIdentifierInput("ERP", "1")).Should().Equal(LocationErrors.Validation.ExternalSystemRequired);
    }

    public static TheoryData<ListLocationsQuery, string> InvalidLists => new()
    {
        { new ListLocationsQuery(), PartyListErrors.FilterRequired },
        { new ListLocationsQuery { Status = "Lost" }, ApplicationErrors.Validation.StatusInvalid },
        { new ListLocationsQuery { Search = new string('a', 201) }, ApplicationErrors.Validation.SearchTooLong },
        { new ListLocationsQuery { CountryCode = "Peru" }, PartyErrors.Validation.CountryCodeInvalid },
        { new ListLocationsQuery { Scheme = "GLN" }, LocationErrors.Validation.IdentifierFilterIncomplete },
        { new ListLocationsQuery { Scheme = "X", IdentifierValue = "1" }, LocationErrors.Validation.SchemeInvalid },
        { new ListLocationsQuery { CountryCode = "PE", Limit = 201 }, PartyListErrors.LimitOutOfRange },
        { new ListLocationsQuery { CountryCode = "PE", Cursor = "x" }, PartyListErrors.CursorInvalid },
    };

    [Theory]
    [MemberData(nameof(InvalidLists), DisableDiscoveryEnumeration = true)]
    public async Task Un_listado_con_filtros_invalidos_no_llega_a_la_base(ListLocationsQuery query, string error)
    {
        (await new ListLocationsQueryHandler(_store.Object, new(_clock.Object)).Handle(query, Ct)).Error.Should().Be(error);
        _store.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task El_cursor_solo_vale_con_los_mismos_filtros()
    {
        var last = new LocationPosition("A", Guid.NewGuid());
        _store.Setup(s => s.ListAsync(It.IsAny<LocationFilter>(), It.IsAny<LocationWindow>(), It.IsAny<CancellationToken>())).ReturnsAsync(new LocationRows([], last));
        var handler = new ListLocationsQueryHandler(_store.Object, new(_clock.Object));
        var query = new ListLocationsQuery { CountryCode = "PE" };

        var cursor = (await handler.Handle(query, Ct)).Value.NextCursor;
        (await handler.Handle(query with { Cursor = cursor, Limit = 5 }, Ct)).IsSuccess.Should().BeTrue();
        (await handler.Handle(query with { Cursor = cursor, CountryCode = "CL" }, Ct)).Error.Should().Be(PartyListErrors.CursorInvalid);

        _store.Verify(s => s.ListAsync(It.IsAny<LocationFilter>(), new LocationWindow(5, last), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Buscar_parecidas_pide_pais_y_algo_con_que_comparar()
    {
        var handler = new FindSimilarLocationsQueryHandler(_store.Object, new(_clock.Object));
        async Task<string> ErrorOf(LocationLikeness likeness) => (await handler.Handle(new FindSimilarLocationsQuery(likeness), Ct)).Error;

        (await ErrorOf(new LocationLikeness("") { Name = "x" })).Should().Be(PartyErrors.Validation.CountryCodeInvalid);
        (await ErrorOf(new LocationLikeness("PE"))).Should().Be(LocationErrors.Validation.DuplicateFilterRequired);
        (await ErrorOf(new LocationLikeness("PE") { Latitude = 1 })).Should().Be(LocationErrors.Validation.LongitudeInvalid);
        (await ErrorOf(new LocationLikeness("PE") { Longitude = 1 })).Should().Be(LocationErrors.Validation.LatitudeInvalid);
    }

    [Fact]
    public async Task Leer_una_que_no_existe_es_un_404_y_los_tipos_inactivos_se_piden()
    {
        _store.Setup(s => s.ListTypesAsync(It.IsAny<CancellationToken>())).ReturnsAsync([new LocationTypeDto("A", "A", true), new LocationTypeDto("B", "B", false)]);
        var types = new ListLocationTypesQueryHandler(_store.Object);

        (await new GetLocationQueryHandler(_store.Object, new(_clock.Object)).Handle(new GetLocationQuery(Guid.NewGuid()), Ct)).Error.Should().Be(LocationErrors.NotFound);
        (await new ListLocationUsesQueryHandler(_store.Object).Handle(new ListLocationUsesQuery(Guid.NewGuid()), Ct)).Error.Should().Be(LocationErrors.NotFound);
        (await types.Handle(new ListLocationTypesQuery(false), Ct)).Value.Should().ContainSingle();
        (await types.Handle(new ListLocationTypesQuery(true), Ct)).Value.Should().HaveCount(2);
    }
}
