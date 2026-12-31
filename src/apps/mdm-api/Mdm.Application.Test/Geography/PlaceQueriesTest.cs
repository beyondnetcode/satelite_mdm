namespace Mdm.Application.Test.Geography;

using FluentAssertions;
using Moq;
using Mdm.Application.Common;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Geography.Queries;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>Reglas de PL-01, PL-02, PL-04 y CO-05: qué se admite, qué llega al almacén y qué se responde.</summary>
public sealed class PlaceQueriesTest
{
    private static readonly DateOnly Today = new(2026, 6, 15);
    private static readonly ListPlacesQuery ByCountry = new() { CountryCode = "CL" };

    private readonly Mock<IPlaceReadStore> _store = new();
    private readonly Mock<IReferenceReadStore> _countries = new();
    private readonly Mock<TimeProvider> _clock = new();
    private PlaceFilter? _filter;
    private PlaceWindow? _window;
    private PlaceRows _rows = new([], null, null);

    public PlaceQueriesTest()
    {
        // 02:00 UTC del 16 es todavía el 15 en Lima.
        _clock.Setup(c => c.GetUtcNow()).Returns(new DateTimeOffset(2026, 6, 16, 2, 0, 0, TimeSpan.Zero));
        _store.Setup(s => s.ListAsync(It.IsAny<PlaceFilter>(), It.IsAny<PlaceWindow>(), It.IsAny<CancellationToken>()))
            .Callback((PlaceFilter f, PlaceWindow w, CancellationToken _) => (_filter, _window) = (f, w))
            .ReturnsAsync(() => _rows);
    }

    public static TheoryData<ListPlacesQuery, string> NoAdmitidas() => new()
    {
        { new ListPlacesQuery(), PartyListErrors.FilterRequired },
        { new ListPlacesQuery { Type = "Country", Statuses = ["Active"] }, PartyListErrors.FilterRequired },
        { ByCountry with { Limit = 201 }, PartyListErrors.LimitOutOfRange },
        { ByCountry with { Limit = 10, Page = 2 }, PartyListErrors.PaginationModeConflict },
        { ByCountry with { Page = 0 }, ApplicationErrors.Validation.PageInvalid },
        { ByCountry with { PageSize = 101 }, ApplicationErrors.Validation.PageSizeInvalid },
        { ByCountry with { Page = 101, PageSize = 100 }, PartyListErrors.PageTooDeep },
        { ByCountry with { Limit = 10, Cursor = "no-es-un-cursor" }, PartyListErrors.CursorInvalid },
        { ByCountry with { Name = "a" }, PlaceQueryErrors.NameLength },
        { ByCountry with { NameMatch = "exact" }, PlaceQueryErrors.NameMatchInvalid },
        { new ListPlacesQuery { Name = "lima", NameMatch = "contains" }, PlaceQueryErrors.SearchTooBroad },
        { ByCountry with { SchemeCode = "CUT-CL" }, PlaceQueryErrors.SchemeRequiresCode },
        { ByCountry with { Code = new string('1', 36) }, PlaceQueryErrors.CodeTooLong },
        { new ListPlacesQuery { PathPrefix = new string('1', 401) }, PlaceQueryErrors.PathTooLong },
        { new ListPlacesQuery { CountryCode = "cl" }, PartyErrors.Validation.CountryCodeInvalid },
        { ByCountry with { Type = "Comuna" }, PlaceQueryErrors.TypeInvalid },
        { ByCountry with { Level = 7 }, PlaceQueryErrors.LevelInvalid },
        { new ListPlacesQuery { Name = "lima", Level = 1 }, PlaceQueryErrors.LevelRequiresCountry },
        { ByCountry with { Statuses = ["Closed"] }, ApplicationErrors.Validation.StatusInvalid },
        { ByCountry with { View = "full" }, PlaceQueryErrors.ViewInvalid },
        { ByCountry with { SortBy = "code" }, ApplicationErrors.Validation.SortByInvalid },
        { ByCountry with { SortOrder = "up" }, ApplicationErrors.Validation.SortOrderInvalid },
    };

    [Theory]
    [MemberData(nameof(NoAdmitidas))]
    public async Task Una_busqueda_mal_formada_o_sin_acotar_no_llega_al_almacen(ListPlacesQuery query, string error)
    {
        var result = await ListAsync(query);

        result.Error.Should().Be(error);
        _filter.Should().BeNull();
    }

    [Fact]
    public async Task El_filtro_llega_normalizado_con_el_dia_de_Lima_y_sin_los_historicos()
    {
        await ListAsync(ByCountry with { Name = " ñuñoa ", Code = "13 120", Type = "AdministrativeDivision", Level = 3 });

        _filter.Should().BeEquivalentTo(
            new { Day = Today, Name = "NUNOA", NameContains = false, CodeValue = "13120", CountryCode = "CL", Type = PlaceType.AdministrativeDivision, Level = 3, Sort = PlaceSort.Name },
            o => o.ExcludingMissingMembers());
        _filter!.Statuses.Should().Equal(PlaceStatus.Active, PlaceStatus.Inactive);
    }

    [Fact]
    public async Task Sin_limite_ni_cursor_pagina_por_desplazamiento_con_total()
    {
        _rows = new PlaceRows([], null, 45);

        var page = await ListAsync(ByCountry with { Page = 3 });

        _window.Should().Be(new PlaceWindow(20, Skip: 40, WithTotal: true));
        page.Value.TotalCount.Should().Be(45);
        page.Value.NextCursor.Should().BeNull();
    }

    [Fact]
    public async Task El_cursor_continua_tras_la_ultima_fila_y_solo_sirve_para_la_misma_busqueda()
    {
        var last = new PlacePosition("NUNOA", Guid.NewGuid());
        _rows = new PlaceRows([], last, null);
        var query = ByCountry with { Limit = 10 };
        var cursor = (await ListAsync(query)).Value.NextCursor;

        (await ListAsync(query with { Limit = 25, Cursor = cursor })).IsSuccess.Should().BeTrue();
        _window!.After.Should().Be(last);

        (await ListAsync(query with { CountryCode = "PE", Cursor = cursor })).Error.Should().Be(PartyListErrors.CursorInvalid);
    }

    [Fact]
    public async Task Un_codigo_de_dos_lugares_no_se_adivina()
    {
        Finds(Match(Guid.NewGuid(), "UBIGEO-INEI"), Match(Guid.NewGuid(), "CUT-CL"));

        var result = await ResolveAsync("15");

        result.Value.Place.Should().BeNull();
        result.Value.CandidateSchemes.Should().Equal("CUT-CL", "UBIGEO-INEI");
    }

    [Fact]
    public async Task Un_codigo_se_busca_normalizado_y_da_su_lugar()
    {
        var match = Match(Guid.NewGuid(), "UBIGEO-INEI");
        Finds(match);
        _store.Setup(s => s.GetAsync(new PlaceLookup(match.PlaceId, Today, false), It.IsAny<CancellationToken>())).ReturnsAsync(Place(match.PlaceId));

        var result = await ResolveAsync(" 15 01 22 ");

        result.Value.MatchedCode.Should().Be(match.Code);
        result.Value.Place!.Node.Self.Id.Should().Be(match.PlaceId);
        _store.Verify(s => s.FindByCodeAsync(new CodeLookup("150122", null, Today), It.IsAny<CancellationToken>()));
    }

    [Fact]
    public async Task Sin_valor_es_invalido_y_un_codigo_que_nadie_tiene_no_se_encuentra()
    {
        Finds();

        (await ResolveAsync(" ")).Error.Should().Be(PlaceQueryErrors.CodeRequired);
        (await ResolveAsync("999999")).Error.Should().Be(DomainErrors.Geography.PlaceNotFound);
    }

    [Fact]
    public async Task Un_lugar_que_no_esta_no_se_encuentra()
    {
        var result = await new GetPlaceQueryHandler(_store.Object, new(_clock.Object)).Handle(new GetPlaceQuery(Guid.NewGuid()), CancellationToken.None);

        result.Error.Should().Be(DomainErrors.Geography.PlaceNotFound);
    }

    [Theory]
    [InlineData(true, DomainErrors.Geography.SchemaNotDeclared)]
    [InlineData(false, DomainErrors.Geography.CountryNotFound)]
    public async Task Un_pais_sin_niveles_no_es_lo_mismo_que_un_pais_que_no_esta(bool exists, string error)
    {
        _countries.Setup(c => c.GetCountryAsync("BR", Today, It.IsAny<CancellationToken>())).ReturnsAsync(exists ? Brazil() : null);

        var result = await new GetTerritorialSchemaQueryHandler(_store.Object, _countries.Object, new(_clock.Object))
            .Handle(new GetTerritorialSchemaQuery("BR"), CancellationToken.None);

        result.Error.Should().Be(error);
    }

    [Fact]
    public async Task Un_pais_sin_formato_de_direccion_usa_el_generico_y_uno_que_no_esta_no_se_encuentra()
    {
        var declared = new AddressFormatDto("PE", AddressFormat.Generic, IsGeneric: false, 3, new AuditDto(null, null, null, null));
        var store = new Mock<IAddressReadStore>();
        store.Setup(s => s.GetFormatAsync("PE", It.IsAny<CancellationToken>())).ReturnsAsync(declared);
        _countries.Setup(c => c.GetCountryAsync("BR", Today, It.IsAny<CancellationToken>())).ReturnsAsync(Brazil());
        var handler = new GetAddressFormatQueryHandler(store.Object, _countries.Object, new(_clock.Object));

        (await handler.Handle(new GetAddressFormatQuery("PE"), CancellationToken.None)).Value.Should().Be(declared);
        (await handler.Handle(new GetAddressFormatQuery("BR"), CancellationToken.None)).Value.Should().Match<AddressFormatDto>(f => f.IsGeneric && f.Version == 0);
        (await handler.Handle(new GetAddressFormatQuery("ZZ"), CancellationToken.None)).Error.Should().Be(DomainErrors.Geography.CountryNotFound);
    }

    private static CountryDto Brazil() =>
        new(new CountrySummaryDto(Guid.NewGuid(), "BR", "BRA", "076", "Brasil", "Brazil", "Active", 2), null, null, new AuditDto(null, null, null, null));

    private static PlaceCodeMatchDto Match(Guid place, string scheme) => new(
        place, new OfficialCodeDto(Guid.NewGuid(), scheme, "15", "Autoridad", true, null, null, true, new SourceRefDto("F", null), new LicenseDto("InternalOnly", null)));

    private static PlaceDto Place(Guid id) => new(
        new PlaceNodeDto(new PlaceRefDto(id, "AdministrativeDivision", "Active", 3, "Miraflores", null), "PE", null, "PE/15/1501/150122", [], 1),
        "Distrito", null, null, true, new AuditDto(null, null, null, null));

    private void Finds(params PlaceCodeMatchDto[] matches) =>
        _store.Setup(s => s.FindByCodeAsync(It.IsAny<CodeLookup>(), It.IsAny<CancellationToken>())).ReturnsAsync(matches);

    private Task<Result<PlaceResolutionDto>> ResolveAsync(string value) =>
        new ResolvePlaceQueryHandler(_store.Object, new(_clock.Object)).Handle(new ResolvePlaceQuery(value, null), CancellationToken.None);

    private Task<Result<PlacePageDto>> ListAsync(ListPlacesQuery query) =>
        new ListPlacesQueryHandler(_store.Object, new(_clock.Object)).Handle(query, CancellationToken.None);
}
