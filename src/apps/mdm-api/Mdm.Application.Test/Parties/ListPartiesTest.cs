namespace Mdm.Application.Test.Parties;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Parties;

/// <summary>Reglas de P-01: qué se admite, qué filtro llega al almacén y cómo continúa el cursor.</summary>
public sealed class ListPartiesTest
{
    private static readonly DateTimeOffset Now = new(2026, 6, 15, 12, 0, 0, TimeSpan.Zero);
    private static readonly ListPartiesQuery ByText = new() { Search = " Perú " };

    private readonly Mock<IPartyReadStore> _store = new();
    private readonly ListPartiesQueryHandler _handler;
    private PartyFilter? _filter;
    private PartyWindow? _window;
    private PartyRows _rows = new([], null, null);

    public ListPartiesTest()
    {
        var clock = new Mock<TimeProvider>();
        clock.Setup(c => c.GetUtcNow()).Returns(Now);
        _store.Setup(s => s.ListAsync(It.IsAny<PartyFilter>(), It.IsAny<PartyWindow>(), It.IsAny<CancellationToken>()))
            .Callback<PartyFilter, PartyWindow, CancellationToken>((filter, window, _) => (_filter, _window) = (filter, window))
            .ReturnsAsync(() => _rows);
        _handler = new ListPartiesQueryHandler(_store.Object, new(clock.Object));
    }

    private Task<Domain.Kernel.Result<PartyPageDto>> ListAsync(ListPartiesQuery query) => _handler.Handle(query, TestContext.Current.CancellationToken);

    public static TheoryData<ListPartiesQuery, string> Rejected => new()
    {
        { new ListPartiesQuery(), PartyListErrors.FilterRequired },
        { new ListPartiesQuery { Search = "  " }, PartyListErrors.FilterRequired },
        { ByText with { Limit = 0 }, PartyListErrors.LimitOutOfRange },
        { ByText with { Limit = 201 }, PartyListErrors.LimitOutOfRange },
        { ByText with { Page = 1, Limit = 10 }, PartyListErrors.PaginationModeConflict },
        { ByText with { Page = 1, Cursor = "x" }, PartyListErrors.PaginationModeConflict },
        { ByText with { Page = 0 }, ApplicationErrors.Validation.PageInvalid },
        { ByText with { PageSize = 101 }, ApplicationErrors.Validation.PageSizeInvalid },
        { ByText with { Page = 101, PageSize = 100 }, PartyListErrors.PageTooDeep },
        { ByText with { Page = int.MaxValue, PageSize = 100 }, PartyListErrors.PageTooDeep },
        { ByText with { SortBy = "name" }, ApplicationErrors.Validation.SortByInvalid },
        { ByText with { SortOrder = "up" }, ApplicationErrors.Validation.SortOrderInvalid },
        { ByText with { Status = "active" }, ApplicationErrors.Validation.StatusInvalid },
        { ByText with { Type = "X" }, PartyErrors.Validation.TypeInvalid },
        { ByText with { Search = new string('x', 201) }, ApplicationErrors.Validation.SearchTooLong },
        { ByText with { CountryCode = "per" }, PartyErrors.Validation.CountryCodeInvalid },
        { ByText with { RoleTypeCodes = [.. Enumerable.Range(0, 11).Select(i => $"R{i}")] }, PartyListErrors.RoleTypeCodesTooMany },
        { new ListPartiesQuery { SchemeCode = "PE-RUC", IdentifierValue = "1" }, PartyListErrors.IdentifierFilterIncomplete },
        { new ListPartiesQuery { CountryCode = "PE", SchemeCode = "PE-RUC" }, PartyListErrors.IdentifierFilterIncomplete },
        { new ListPartiesQuery { UpdatedSince = Now.AddDays(-32) }, PartyListErrors.RangeExceeded },
        { new ListPartiesQuery { UpdatedSince = Now, RoleTypeCodes = ["CUSTOMER"] }, PartyListErrors.RoleSyncNotSupported },
        { ByText with { Cursor = "no-es-un-cursor" }, PartyListErrors.CursorInvalid },
    };

    [Theory]
    [MemberData(nameof(Rejected))]
    public async Task Una_consulta_invalida_no_llega_al_almacen(ListPartiesQuery query, string error)
    {
        (await ListAsync(query)).Error.Should().Be(error);
        _filter.Should().BeNull();
    }

    [Fact]
    public async Task Sin_estado_se_omiten_archivadas_y_fusionadas_salvo_al_buscar_un_identificador_exacto()
    {
        await ListAsync(ByText);
        _filter!.Statuses.Should().Equal(PartyStatus.Active, PartyStatus.Suspended);
        _filter.Search.Should().Be("Perú");
        _window.Should().Be(new PartyWindow(50));

        await ListAsync(new ListPartiesQuery { CountryCode = "PE", SchemeCode = "PE-RUC", IdentifierValue = "2010-0412 447" });
        _filter.Statuses.Should().BeEmpty();
        _filter.CountryCode.Should().BeNull();
        _filter.Identifier.Should().Be(new IdentifierKey("PE", "PE-RUC", "20100412447"));

        await ListAsync(ByText with { Status = "Archived" });
        _filter.Statuses.Should().Equal(PartyStatus.Archived);
    }

    [Theory]
    [InlineData("201", null)]
    [InlineData("20-10", "2010")]
    public async Task El_texto_se_compara_con_identificadores_desde_cuatro_caracteres(string search, string? identifier)
    {
        await ListAsync(new ListPartiesQuery { Search = search });

        _filter!.SearchIdentifier.Should().Be(identifier);
    }

    [Fact]
    public async Task La_sincronizacion_fija_el_orden_por_ultimo_cambio()
    {
        await ListAsync(new ListPartiesQuery { UpdatedSince = Now.AddDays(-1), SortBy = "code", SortOrder = "desc" });

        _filter!.Should().Match<PartyFilter>(f => f.Sort == PartySort.UpdatedAt && !f.Descending && f.Statuses.Count == 0);
    }

    [Fact]
    public async Task El_cursor_continua_tras_la_ultima_fila_y_no_sirve_para_otra_consulta()
    {
        var last = new PartyPosition("ÁÑ+/=", Guid.NewGuid());
        _rows = new PartyRows([], last, null);
        var first = (await ListAsync(ByText)).Value;
        first.HasMore.Should().BeTrue();
        first.NextCursor.Should().MatchRegex("^[A-Za-z0-9_-]+$");

        (await ListAsync(ByText with { Cursor = first.NextCursor, Limit = 10 })).IsSuccess.Should().BeTrue();
        _window.Should().Be(new PartyWindow(10, last));

        (await ListAsync(ByText with { Cursor = first.NextCursor, SortBy = "legalName" })).Error.Should().Be(PartyListErrors.CursorInvalid);
    }

    [Fact]
    public async Task Un_cursor_con_una_fecha_ilegible_se_rechaza_antes_de_consultar()
    {
        var query = ByText with { SortBy = "createdAt" };
        _rows = new PartyRows([], new PartyPosition("ayer", Guid.NewGuid()), null);
        var cursor = (await ListAsync(query)).Value.NextCursor;

        (await ListAsync(query with { Cursor = cursor })).Error.Should().Be(PartyListErrors.CursorInvalid);
    }

    [Fact]
    public async Task Por_desplazamiento_salta_paginas_y_pide_el_total()
    {
        _rows = new PartyRows([], new PartyPosition("A", Guid.NewGuid()), 41);

        var page = (await ListAsync(ByText with { Page = 3 })).Value;

        _window.Should().Be(new PartyWindow(20, Skip: 40, WithTotal: true));
        page.Should().Match<PartyPageDto>(p => p.TotalCount == 41 && p.NextCursor == null);
    }
}
