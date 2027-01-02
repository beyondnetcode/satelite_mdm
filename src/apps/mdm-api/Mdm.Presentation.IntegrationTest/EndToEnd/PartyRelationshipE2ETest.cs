using System.Net;
using System.Text.Json;
using FluentAssertions;
using Mdm.Presentation.IntegrationTest.Support;

namespace Mdm.Presentation.IntegrationTest.EndToEnd;

/// <summary>Relaciones entre socios y sus tipos (R-01 a R-04, C-04, C-24 y C-25 de API-MDM-002, D-114) por HTTP real y contra SQL Server.</summary>
[Collection(MdmApiCollection.Name)]
public sealed class PartyRelationshipE2ETest(MdmApiFixture fixture) : PartyLinksTestBase(fixture)
{
    private const string Root = "/api/v1/party-relationships";
    private const string Kinds = "/api/v1/catalogs/relationship-kinds";

    private static Call Start(Partner from, Partner to, string kind = "PARENT_OF") =>
        new(HttpMethod.Post, Root) { Body = new { fromPartyId = from.Id, toPartyId = to.Id, kindCode = kind } };

    private static Call StartOn(Partner from, Partner to, (string From, string? To) dates) => new(HttpMethod.Post, Root)
    {
        Body = new { fromPartyId = from.Id, toPartyId = to.Id, kindCode = "PARENT_OF", validFrom = dates.From, validTo = dates.To },
    };

    private async Task<Guid> StartedAsync(Call call) => (await CreatedAsync(call)).GetProperty("id").GetGuid();

    private async Task<long> KindVersionAsync(string code) =>
        Items(await ReadAsync(Kinds)).Single(k => Text(k, "code") == code).GetProperty("version").GetInt64();

    [Fact]
    public async Task Una_relacion_empieza_se_lee_desde_los_dos_lados_y_termina()
    {
        RequireApi();
        var (parent, child) = (await CompanyAsync("M"), await CompanyAsync("F"));
        var id = await StartedAsync(StartOn(parent, child, (Day(-5), null)));

        var found = await ReadAsync($"{Root}/{id}");
        (Text(found, "status"), found.GetProperty("isCurrent").GetBoolean(), Text(found.GetProperty("toParty"), "code")).Should().Be(("Active", true, child.Code));
        foreach (var query in new[] { $"partyId={child.Id}", $"fromPartyId={parent.Id}", $"toPartyId={child.Id}&kindCode=PARENT_OF", $"partyId={parent.Id}&currentOnly=true" })
        {
            Items(await ReadAsync($"{Root}?{query}&limit=10")).Should().ContainSingle(query);
        }

        (await WrittenAsync(new Call(HttpMethod.Post, $"{Root}/{id}/end") { IfMatch = Quote(1), Body = new { validTo = Day(-1), reason = "Se vendió" } })).Should().Be(2);
        var ended = await ReadAsync($"{Root}/{id}");
        (Text(ended, "status"), Text(ended, "validTo"), ended.GetProperty("isCurrent").GetBoolean()).Should().Be(("Ended", Day(-1), false));
        Items(await ReadAsync($"{Root}?partyId={child.Id}&currentOnly=true&limit=10")).Should().BeEmpty();
        await RejectedAsync(new Call(HttpMethod.Post, $"{Root}/{id}/end") { IfMatch = Quote(2) }, HttpStatusCode.Conflict, "party_relationship.already_ended");
        (await ReadAsync(parent.Url)).GetProperty("version").GetInt64().Should().Be(1, "una relación no cambia la versión de sus socios");
    }

    [Fact]
    public async Task Cada_regla_tiene_su_codigo_y_el_rol_que_falta_dice_cual()
    {
        RequireApi();
        var (a, b, c) = (await CompanyAsync("A"), await CompanyAsync("B"), await CompanyAsync("C"));
        var customer = await CreatePartnerAsync(Unique + "X", new { roleTypeCode = "CUSTOMER" });
        await StartedAsync(Start(a, b));
        await StartedAsync(Start(b, c));

        await RejectedAsync(Start(a, a), HttpStatusCode.UnprocessableEntity, "party_relationship.self_reference");
        await RejectedAsync(Start(a, c, kind: "NO_EXISTE"), HttpStatusCode.UnprocessableEntity, "party_relationship.kind_unknown");
        await RejectedAsync(Start(a, new Partner(Guid.NewGuid(), "X", "X")), HttpStatusCode.UnprocessableEntity, "party_relationship.party_not_found");
        await RejectedAsync(Start(c, a), HttpStatusCode.UnprocessableEntity, "party_relationship.cycle");
        await RejectedAsync(Start(a, b), HttpStatusCode.Conflict, "party_relationship.overlap");
        await RejectedAsync(StartOn(a, c, (Day(-60), null)), HttpStatusCode.UnprocessableEntity, "party_relationship.role_not_current");
        var missing = await RejectedAsync(Start(a, customer), HttpStatusCode.UnprocessableEntity, "party_relationship.role_required");
        (Text(missing, "end"), missing.GetProperty("partyId").GetGuid(), missing.GetProperty("requiredRoleTypeCodes")[0].GetString()).Should().Be(("to", customer.Id, "INTERNAL_COMPANY"));
        await InvalidAsync(new Call(HttpMethod.Post, Root) { Body = new { fromPartyId = a.Id, kindCode = "PARENT_OF" } }, "toPartyId", "validation.id_required");
        await InvalidAsync(StartOn(a, c, (Day(), Day(-1))), "validTo", "validation.valid_to_before_valid_from");

        await ActAsync(c, new Step(HttpMethod.Delete, string.Empty));
        await RejectedAsync(Start(a, c), HttpStatusCode.Conflict, "party_relationship.party_not_active");
    }

    [Fact]
    public async Task Terminar_exige_la_version_de_la_relacion_y_otro_tenant_no_la_ve()
    {
        RequireApi();
        var (parent, child) = (await CompanyAsync("M"), await CompanyAsync("F"));
        var id = await StartedAsync(Start(parent, child));
        Call End(string? ifMatch) => new(HttpMethod.Post, $"{Root}/{id}/end") { IfMatch = ifMatch };

        await RejectedAsync(End(null), HttpStatusCode.PreconditionRequired, "precondition.required");
        await RejectedAsync(End(Quote(7)), HttpStatusCode.PreconditionFailed, "precondition.failed");
        await InvalidAsync(End(Quote(1)) with { Body = new { validTo = Day(-1) } }, "validTo", "validation.valid_to_before_valid_from");
        await RejectedAsync(End(Quote(1)) with { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(new Call(HttpMethod.Get, $"{Root}/{id}") { Token = TokenOfB }, HttpStatusCode.NotFound, "common.not_found");
        await RejectedAsync(Start(parent, child) with { Token = TokenOfB }, HttpStatusCode.UnprocessableEntity, "party_relationship.party_not_found");
        Items(await ReadAsync($"{Root}?partyId={parent.Id}&limit=10", TokenOfB)).Should().BeEmpty();
    }

    /// <summary>D-141: con fecha o sin ella, con su versión; deja de bloquear y se lee como anulada.</summary>
    [Fact]
    public async Task Una_relacion_que_no_empezo_se_anula_y_otra_ocupa_sus_fechas()
    {
        RequireApi();
        var (parent, child) = (await CompanyAsync("M"), await CompanyAsync("F"));
        var start = StartOn(parent, child, (Day(20), null));
        Call End(Guid id, string? ifMatch, object? body = null) => new(HttpMethod.Post, $"{Root}/{id}/end") { IfMatch = ifMatch, Body = body };

        var id = await StartedAsync(start);
        (await ReadAsync($"{Root}/{id}")).GetProperty("isCurrent").GetBoolean().Should().BeFalse();
        await RejectedAsync(StartOn(child, parent, (Day(20), null)), HttpStatusCode.UnprocessableEntity, "party_relationship.cycle");
        await RejectedAsync(End(id, null), HttpStatusCode.PreconditionRequired, "precondition.required");
        await InvalidAsync(End(id, Quote(1), new { validTo = Day(18) }), "validTo", "validation.valid_to_before_valid_from");
        await RejectedAsync(End(id, Quote(7)), HttpStatusCode.PreconditionFailed, "precondition.failed");
        (await WrittenAsync(End(id, Quote(1), new { validTo = Day(19), reason = "Se registró por error" }))).Should().Be(2);

        var annulled = await ReadAsync($"{Root}/{id}");
        (Text(annulled, "status"), Text(annulled, "validFrom"), Text(annulled, "validTo"), annulled.GetProperty("isCurrent").GetBoolean()).Should().Be(("Ended", Day(20), Day(19), false));
        await RejectedAsync(End(id, Quote(2)), HttpStatusCode.Conflict, "party_relationship.already_ended");

        var second = await StartedAsync(start);
        (await WrittenAsync(End(second, Quote(1)))).Should().Be(2, "sin fecha también la anula");
        Text(await ReadAsync($"{Root}/{second}"), "validTo").Should().Be(Day(19));
        await StartedAsync(StartOn(child, parent, (Day(20), null)));
        Items(await ReadAsync($"{Root}?partyId={parent.Id}&limit=10")).Should().HaveCount(3, "las anuladas se siguen leyendo");
    }

    /// <summary>D-141: C-25 cuenta y nombra la relación por empezar, C-24 la respeta y anularla deja quitar el rol.</summary>
    [Fact]
    public async Task Un_rol_del_que_depende_una_relacion_que_no_empezo_no_se_quita_hasta_anularla()
    {
        RequireApi();
        const string Url = Kinds + "/AGENT_OF/role-rules/impact?fromRoleTypeCodes=FREIGHT_FORWARDER,SHIPPING_AGENT&limit=200";
        async Task<Partner> OwnAsync(string suffix, params object[] roles)
        {
            var body = await CreatedAsync(new Call(HttpMethod.Post, PartiesUrl) { Body = PartyBody(Unique + suffix, NewRuc(), roles), Token = InternalToken });
            return new Partner(body.GetProperty("id").GetGuid(), Unique + suffix, string.Empty);
        }

        static (int, int, int) CountsOf(JsonElement i) =>
            (i.GetProperty("relationshipCount").GetInt32(), i.GetProperty("affectedCount").GetInt32(), i.GetProperty("affectedRelationshipCount").GetInt32());

        var before = CountsOf(await ReadAsync(Url, InternalToken));
        var (agent, principal) = (await OwnAsync("A", new { roleTypeCode = "CUSTOMS_BROKER" }), await OwnAsync("R"));
        var id = await StartedAsync(new Call(HttpMethod.Post, Root)
        {
            Body = new { fromPartyId = agent.Id, toPartyId = principal.Id, kindCode = "AGENT_OF", validFrom = Day(30) },
            Token = InternalToken,
        });

        var impact = await ReadAsync(Url, InternalToken);
        CountsOf(impact).Should().Be((before.Item1 + 1, before.Item2 + 1, before.Item3 + 1));
        var item = Items(impact).Single(i => i.GetProperty("relationshipId").GetGuid() == id);
        (Text(item, "code"), Text(item, "validFrom"), item.GetProperty("roleTypeCodes")[0].GetString()).Should().Be((agent.Code, Day(30), "CUSTOMS_BROKER"));
        var version = await KindVersionAsync("AGENT_OF");
        await RejectedAsync(
            new Call(HttpMethod.Put, Kinds + "/AGENT_OF/role-rules")
            {
                Body = new { fromRoleTypeCodes = new[] { "FREIGHT_FORWARDER", "SHIPPING_AGENT" }, toRoleTypeCodes = Array.Empty<string>() }, IfMatch = Quote(version), Token = InternalToken,
            },
            HttpStatusCode.Conflict,
            "relationship_kind.role_in_use");

        await WrittenAsync(new Call(HttpMethod.Post, $"{Root}/{id}/end") { IfMatch = Quote(1), Token = InternalToken });
        CountsOf(await ReadAsync(Url, InternalToken)).Should().Be(before);
    }

    [Fact]
    public async Task Dos_altas_iguales_a_la_vez_dejan_una_sola()
    {
        RequireApi();
        var (parent, child) = (await CompanyAsync("M"), await CompanyAsync("F"));

        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => SendAsync(Start(parent, child))));

        responses.Select(r => r.StatusCode).Order().Should().Equal(
            [HttpStatusCode.Created, .. Enumerable.Repeat(HttpStatusCode.Conflict, 5)]);
        Array.ForEach(responses, r => r.Dispose());
    }

    [Fact]
    public async Task La_lista_pagina_por_cursor_y_por_desplazamiento_y_pide_un_filtro()
    {
        RequireApi();
        var parent = await CompanyAsync("M");
        foreach (var suffix in new[] { "1", "2", "3" })
        {
            await StartedAsync(Start(parent, await CompanyAsync(suffix)));
        }

        var first = await ReadAsync($"{Root}?fromPartyId={parent.Id}&limit=2");
        var second = await ReadAsync($"{Root}?fromPartyId={parent.Id}&limit=2&cursor={Uri.EscapeDataString(Text(first, "nextCursor")!)}");
        Items(first).Concat(Items(second)).Select(r => Text(r.GetProperty("toParty"), "code")).Should().Equal(Unique + "1", Unique + "2", Unique + "3");
        second.GetProperty("hasMore").GetBoolean().Should().BeFalse();
        using var offset = await SendAsync(new Call(HttpMethod.Get, $"{Root}?fromPartyId={parent.Id}&page=2&pageSize=2"));
        offset.Headers.GetValues("Deprecation").Should().Equal("true");
        var page = await JsonOf(offset);
        (page.GetProperty("totalCount").GetInt32(), Items(page).Count).Should().Be((3, 1));

        var missing = await RejectedAsync(new Call(HttpMethod.Get, Root + "?currentOnly=true"), HttpStatusCode.UnprocessableEntity, "validation.filter_required");
        missing.GetProperty("requiredFilters").GetArrayLength().Should().Be(4);
        await InvalidAsync(new Call(HttpMethod.Get, $"{Root}?partyId={parent.Id}&currentOnly=x"), "currentOnly", "validation.boolean_invalid");
    }

    [Fact]
    public async Task Cambiar_los_roles_de_un_tipo_se_rechaza_mientras_alguna_relacion_dependa_de_ellos()
    {
        RequireApi();
        var (agent, principal) = (await CreatePartnerAsync(Unique + "A", new { roleTypeCode = "CUSTOMS_BROKER" }), await CreatePartnerAsync(Unique + "R"));
        var id = await StartedAsync(Start(agent, principal, kind: "AGENT_OF"));
        var version = await KindVersionAsync("AGENT_OF");
        Call Rules(object body, long expected) => new(HttpMethod.Put, Kinds + "/AGENT_OF/role-rules") { Body = body, IfMatch = Quote(expected), Token = InternalToken };
        var (kept, all) = (new[] { "SHIPPING_AGENT", "FREIGHT_FORWARDER" }, new[] { "CUSTOMS_BROKER", "FREIGHT_FORWARDER", "SHIPPING_AGENT" });
        var none = Array.Empty<string>();

        // El tenant interno cuenta la relación de otro tenant, pero no ve de quién es.
        var impact = await ReadAsync(Kinds + "/AGENT_OF/role-rules/impact?fromRoleTypeCodes=SHIPPING_AGENT,FREIGHT_FORWARDER", InternalToken);
        impact.GetProperty("affectedCount").GetInt32().Should().BePositive();
        Items(impact).Should().BeEmpty();
        await RejectedAsync(Rules(new { fromRoleTypeCodes = kept, toRoleTypeCodes = none }, version), HttpStatusCode.Conflict, "relationship_kind.role_in_use");
        await RejectedAsync(Rules(new { fromRoleTypeCodes = none, toRoleTypeCodes = none }, version), HttpStatusCode.UnprocessableEntity, "relationship_kind.end_rule_required");
        await RejectedAsync(Rules(new { fromRoleTypeCodes = new[] { "NO_EXISTE" }, toRoleTypeCodes = none }, version), HttpStatusCode.UnprocessableEntity, "relationship_kind.role_type_unknown");
        await InvalidAsync(Rules(new { fromRoleTypeCodes = all }, version), "toRoleTypeCodes", "validation.role_type_codes_required");
        await RejectedAsync(Rules(new { fromRoleTypeCodes = all, toRoleTypeCodes = none }, version + 5), HttpStatusCode.PreconditionFailed, "precondition.failed");

        await WrittenAsync(new Call(HttpMethod.Post, $"{Root}/{id}/end") { IfMatch = Quote(1), Body = new { validTo = Day() } });
        (await WrittenAsync(Rules(new { fromRoleTypeCodes = kept, toRoleTypeCodes = none }, version))).Should().Be(version + 1);
        await RejectedAsync(Start(agent, principal, kind: "AGENT_OF"), HttpStatusCode.UnprocessableEntity, "party_relationship.role_required");
        (await WrittenAsync(Rules(new { fromRoleTypeCodes = all, toRoleTypeCodes = none }, version + 1))).Should().Be(version + 2);
        await RejectedAsync(Rules(new { fromRoleTypeCodes = all, toRoleTypeCodes = none }, version) with { Token = null }, HttpStatusCode.Forbidden, "auth.forbidden");
    }

    [Fact]
    public async Task El_impacto_nombra_los_socios_del_tenant_que_pregunta()
    {
        RequireApi();
        Call As(Call call) => call with { Token = InternalToken };
        async Task<Partner> OwnAsync(string suffix, params object[] roles)
        {
            var body = await CreatedAsync(As(new Call(HttpMethod.Post, PartiesUrl) { Body = PartyBody(Unique + suffix, NewRuc(), roles) }));
            return new Partner(body.GetProperty("id").GetGuid(), Unique + suffix, string.Empty);
        }

        // La base es común a las pruebas: se mira lo que añade esta.
        async Task<int> WithoutRuleAsync() =>
            (await ReadAsync(Kinds + "/GROUP_MEMBER_OF/role-rules/impact?fromRoleTypeCodes=&toRoleTypeCodes=SUPPLIER", InternalToken)).GetProperty("affectedCount").GetInt32();

        var before = await WithoutRuleAsync();
        var group = new { roleTypeCode = "INTERNAL_COMPANY" };
        var (member, head) = (await OwnAsync("1", group), await OwnAsync("2", group, new { roleTypeCode = "SUPPLIER" }));
        var id = await StartedAsync(As(Start(member, head, kind: "GROUP_MEMBER_OF")));

        // Se recorren todas las páginas, de una en una.
        const string Impact = Kinds + "/GROUP_MEMBER_OF/role-rules/impact?fromRoleTypeCodes=SUPPLIER&toRoleTypeCodes=CUSTOMER&limit=1";
        var items = new List<JsonElement>();
        for (var next = Impact; next.Length > 0;)
        {
            var page = await ReadAsync(next, InternalToken);
            items.Add(Items(page).Should().ContainSingle().Subject);
            next = Text(page, "nextCursor") is { } cursor ? Impact + "&cursor=" + Uri.EscapeDataString(cursor) : string.Empty;
        }

        var own = items.Where(i => i.GetProperty("relationshipId").GetGuid() == id).ToList();
        own.Select(i => (Text(i, "code"), Text(i, "end"))).Should().Equal((member.Code, "from"), (head.Code, "to"));
        own[0].GetProperty("roleTypeCodes")[0].GetString().Should().Be("INTERNAL_COMPANY");
        (await WithoutRuleAsync()).Should().Be(before, "sin regla no hay dependientes, y la cabeza conserva un rol admitido");
        await RejectedAsync(As(new Call(HttpMethod.Get, Kinds + "/NO_EXISTE/role-rules/impact")), HttpStatusCode.NotFound, "common.not_found");
    }

    /// <summary>G-788: cuántas relaciones son de otros tenants, contadas una vez aunque dependan sus dos extremos, y sin nombrar a nadie.</summary>
    [Fact]
    public async Task El_impacto_dice_cuantas_relaciones_son_de_otros_tenants_sin_nombrarlos()
    {
        RequireApi();
        const string Url = Kinds + "/GROUP_MEMBER_OF/role-rules/impact?fromRoleTypeCodes=SUPPLIER&toRoleTypeCodes=CUSTOMER&limit=2";
        async Task<Partner> MemberAsync(string suffix, string token)
        {
            var body = await CreatedAsync(new Call(HttpMethod.Post, PartiesUrl) { Body = PartyBody(Unique + suffix, NewRuc(), new { roleTypeCode = "INTERNAL_COMPANY" }), Token = token });
            return new Partner(body.GetProperty("id").GetGuid(), Unique + suffix, string.Empty);
        }

        async Task RelateAsync(string token, string head, params string[] members)
        {
            var to = await MemberAsync(head, token);
            foreach (var member in members)
            {
                await StartedAsync(Start(await MemberAsync(member, token), to, "GROUP_MEMBER_OF") with { Token = token });
            }
        }

        static (int All, int Others) CountsOf(JsonElement impact) =>
            (impact.GetProperty("affectedRelationshipCount").GetInt32(), impact.GetProperty("otherTenantsRelationshipCount").GetInt32());

        // La base es común a las pruebas: se mira lo que añade esta.
        var before = await ReadAsync(Url, InternalToken);
        await RelateAsync(InternalToken, "P0", "P1", "P2", "P3");
        await RelateAsync(TokenOfB, "Z0", "Z1", "Z2");

        var impact = await ReadAsync(Url, InternalToken);
        (CountsOf(impact).All - CountsOf(before).All, CountsOf(impact).Others - CountsOf(before).Others).Should().Be((5, 2));
        (impact.GetProperty("affectedCount").GetInt32() - before.GetProperty("affectedCount").GetInt32()).Should().Be(10, "cuenta los dos extremos de cada una");
        var every = await ReadAsync(Url.Replace("limit=2", "limit=200", StringComparison.Ordinal), InternalToken);
        Items(every).Select(i => Text(i, "code")).Should().Contain([Unique + "P0", Unique + "P1"]);
        every.GetRawText().Should().NotContain(Unique + "Z");
        CountsOf(every).Should().Be(CountsOf(impact), "la página no cambia el total");
    }
}
