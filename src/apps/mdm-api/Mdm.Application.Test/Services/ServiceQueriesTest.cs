namespace Mdm.Application.Test.Services;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.DTOs;
using Mdm.Application.Services.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Services;

/// <summary>Consultas de los servicios (S-01, S-03 y S-21): filtros, límites y cursores.</summary>
public sealed class ServiceQueriesTest
{
    private readonly Mock<IServiceReadStore> _store = new();
    private readonly BusinessClock _clock = new(TimeProvider.System);
    private (ServiceFilter Filter, ServiceWindow Window)? _asked;

    public ServiceQueriesTest() =>
        _store.Setup(s => s.ListAsync(It.IsAny<ServiceFilter>(), It.IsAny<ServiceWindow>(), It.IsAny<CancellationToken>()))
            .Callback<ServiceFilter, ServiceWindow, CancellationToken>((f, w, _) => _asked = (f, w))
            .ReturnsAsync(() => new ServiceRows([], new ServicePosition("A", Guid.Empty), _asked!.Value.Window.WithTotal ? 41 : null));

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<Result<ServicePageDto>> ListAsync(ListServicesQuery query) => new ListServicesQueryHandler(_store.Object, _clock).Handle(query, Ct);

    public static TheoryData<ListServicesQuery, string> Rechazadas() => new()
    {
        { new ListServicesQuery { Status = "Retired" }, ApplicationErrors.Validation.StatusInvalid },
        { new ListServicesQuery { UsageKind = "RENT" }, ServiceErrors.Validation.UsageKindInvalid },
        { new ListServicesQuery { SortBy = "price" }, ApplicationErrors.Validation.SortByInvalid },
        { new ListServicesQuery { SortOrder = "up" }, ApplicationErrors.Validation.SortOrderInvalid },
        { new ListServicesQuery { Search = new string('x', 201) }, ApplicationErrors.Validation.SearchTooLong },
        { new ListServicesQuery { Page = 0 }, ApplicationErrors.Validation.PageInvalid },
        { new ListServicesQuery { PageSize = 101 }, ApplicationErrors.Validation.PageSizeInvalid },
        { new ListServicesQuery { Page = 101, PageSize = 100 }, PartyListErrors.PageTooDeep },
        { new ListServicesQuery { Limit = 10, Page = 1 }, PartyListErrors.PaginationModeConflict },
        { new ListServicesQuery { Limit = 201 }, PartyListErrors.LimitOutOfRange },
        { new ListServicesQuery { UsableOnly = true, UpdatedSince = DateTimeOffset.UtcNow }, ServiceListErrors.FilterCombinationInvalid },
        { new ListServicesQuery { UpdatedSince = DateTimeOffset.UtcNow.AddDays(-32) }, PartyListErrors.RangeExceeded },
        { new ListServicesQuery { Limit = 10, Cursor = "nada", Search = "x" }, PartyListErrors.CursorInvalid },
    };

    [Theory]
    [MemberData(nameof(Rechazadas))]
    public async Task Una_consulta_mal_hecha_no_llega_al_almacen(ListServicesQuery query, string error)
    {
        (await ListAsync(query)).Error.Should().Be(error);

        _asked.Should().BeNull();
    }

    [Fact]
    public async Task Sin_filtro_dice_cuales_valen_y_usableOnly_no_es_uno()
    {
        var failed = await ListAsync(new ListServicesQuery { UsableOnly = true, Search = " " });

        failed.Error.Should().Be(PartyListErrors.FilterRequired);
        failed.Details.Should().ContainSingle(d => d.Key == "requiredFilters").Which.Value.Should().BeAssignableTo<string[]>().Which.Should().HaveCount(8);
    }

    [Fact]
    public async Task Por_pagina_salta_y_cuenta_y_por_cursor_sigue_desde_la_ultima_fila()
    {
        var byPage = (await ListAsync(new ListServicesQuery { Search = " dist ", Page = 3, PageSize = 10 })).Value;
        (byPage.TotalCount, _asked!.Value.Window).Should().Be((41, new ServiceWindow(10, Skip: 20, WithTotal: true)));
        _asked.Value.Filter.Search.Should().Be("dist");

        var query = new ListServicesQuery { Search = "dist", Limit = 10 };
        var first = (await ListAsync(query)).Value;
        (first.HasMore, first.TotalCount).Should().Be((true, null));
        (await ListAsync(query with { Cursor = first.NextCursor })).IsSuccess.Should().BeTrue();
        _asked!.Value.Window.After.Should().Be(new ServicePosition("A", Guid.Empty));
        (await ListAsync(query with { Cursor = first.NextCursor, Search = "otra" })).Error.Should().Be(PartyListErrors.CursorInvalid, "el cursor es de otra consulta");
    }

    [Fact]
    public async Task La_sincronizacion_fija_el_orden()
    {
        await ListAsync(new ListServicesQuery { UpdatedSince = DateTimeOffset.UtcNow.AddDays(-1), SortBy = "name", SortOrder = "desc" });

        (_asked!.Value.Filter.Sort, _asked.Value.Filter.Descending).Should().Be((ServiceSort.UpdatedAt, false));
    }

    [Fact]
    public async Task La_ficha_y_el_historial_de_uno_que_no_existe_son_404()
    {
        (await new GetServiceQueryHandler(_store.Object, _clock).Handle(new GetServiceQuery(Guid.NewGuid()), Ct)).Error.Should().Be(ServiceErrors.NotFound);
        (await HistoryAsync(Guid.NewGuid(), null, null)).Error.Should().Be(ServiceErrors.NotFound);
    }

    [Fact]
    public async Task El_historial_sigue_por_la_version_y_su_cursor_solo_vale_para_ese_servicio()
    {
        var id = Guid.NewGuid();
        _store.Setup(s => s.ListHistoryAsync(id, It.IsAny<(long, int)>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid _, (long Before, int Take) w, CancellationToken _) =>
                [.. Enumerable.Range(1, 5).Reverse().Where(v => v < w.Before).Take(w.Take).Select(v => new ServiceHistoryEntryDto("X", v, DateTimeOffset.UnixEpoch, "ana"))]);

        var first = (await HistoryAsync(id, 3, null)).Value;
        first.Items.Select(i => i.Version).Should().Equal(5, 4, 3);
        var second = (await HistoryAsync(id, 3, first.NextCursor)).Value;
        second.Items.Select(i => i.Version).Should().Equal(2, 1);
        (second.HasMore, second.NextCursor).Should().Be((false, null));

        (await HistoryAsync(Guid.NewGuid(), 3, first.NextCursor)).Error.Should().Be(PartyListErrors.CursorInvalid);
        (await HistoryAsync(id, 0, null)).Error.Should().Be(PartyListErrors.LimitOutOfRange);
    }

    private Task<Result<ServiceHistoryPageDto>> HistoryAsync(Guid id, int? limit, string? cursor) =>
        new ListServiceHistoryQueryHandler(_store.Object).Handle(new ListServiceHistoryQuery(id, limit, cursor), Ct);
}
