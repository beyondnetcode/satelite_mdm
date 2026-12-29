using FluentAssertions;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Application.SuiteTenants;
using Mdm.Domain.Kernel;
using Moq;

namespace Mdm.Application.Test.SuiteTenants;

/// <summary>P-35 y P-36 (D-082): valida la consulta y encadena las páginas. Qué tenants se ven lo prueba la lectura real.</summary>
public sealed class SuiteTenantQueriesTest
{
    private static readonly SuiteTenantDto Acme = new(Guid.NewGuid(), "ACME", "Acme");

    private readonly Mock<ISuiteTenantReadStore> _store = new();

    [Theory]
    [InlineData("status", "OTRO", ApplicationErrors.Validation.StatusInvalid)]
    [InlineData("limit", "0", PartyListErrors.LimitOutOfRange)]
    [InlineData("limit", "201", PartyListErrors.LimitOutOfRange)]
    [InlineData("cursor", "ilegible", PartyListErrors.CursorInvalid)]
    public async Task Una_consulta_mal_formada_no_llega_a_la_base(string field, string value, string error)
    {
        var query = new ListSuiteTenantsQuery(null, null, null, null);

        var result = await ListAsync(field switch
        {
            "status" => query with { Status = value },
            "limit" => query with { Limit = int.Parse(value, System.Globalization.CultureInfo.InvariantCulture) },
            _ => query with { Cursor = value },
        });

        result.Error.Should().Be(error);
        _store.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task Un_texto_demasiado_largo_se_rechaza() =>
        (await ListAsync(new ListSuiteTenantsQuery(new string('x', 201), null, null, null))).Error.Should().Be(ApplicationErrors.Validation.SearchTooLong);

    [Fact]
    public async Task El_cursor_continua_tras_la_ultima_fila_y_no_vale_con_otro_filtro()
    {
        var last = new SuiteTenantPosition("ACME", Guid.NewGuid());
        _store.Setup(s => s.ListAsync(It.IsAny<SuiteTenantFilter>(), It.IsAny<CancellationToken>())).ReturnsAsync(new SuiteTenantRows([Acme], last));
        var query = new ListSuiteTenantsQuery(" ac ", "ACTIVE", 1, null);

        var first = await ListAsync(query);
        await ListAsync(query with { Cursor = first.Value.NextCursor });
        var other = await ListAsync(query with { Status = "TRIAL", Cursor = first.Value.NextCursor });

        first.Value.HasMore.Should().BeTrue();
        _store.Verify(s => s.ListAsync(new SuiteTenantFilter("ac", "ACTIVE", 1, last), It.IsAny<CancellationToken>()), Times.Once);
        other.Error.Should().Be(PartyListErrors.CursorInvalid);
    }

    [Fact]
    public async Task Uno_que_no_existe_o_no_se_puede_ver_es_no_encontrado()
    {
        _store.Setup(s => s.GetAsync(Acme.Id, It.IsAny<CancellationToken>())).ReturnsAsync(Acme);
        var handler = new GetSuiteTenantQueryHandler(_store.Object);

        (await handler.Handle(new GetSuiteTenantQuery(Acme.Id), CancellationToken.None)).Value.Should().Be(Acme);
        (await handler.Handle(new GetSuiteTenantQuery(Guid.NewGuid()), CancellationToken.None)).Error.Should().Be(DomainErrors.Tenant.SuiteTenantNotFound);
    }

    private Task<Result<SuiteTenantPageDto>> ListAsync(ListSuiteTenantsQuery query) =>
        new ListSuiteTenantsQueryHandler(_store.Object).Handle(query, CancellationToken.None);
}
