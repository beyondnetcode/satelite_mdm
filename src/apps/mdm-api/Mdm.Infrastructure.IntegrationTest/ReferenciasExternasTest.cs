using FluentAssertions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.ExternalReferences;
using Mdm.Domain.ExternalReferences;
using Mdm.Domain.ExternalSystems;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Las referencias externas contra SQL Server real (D-118).</summary>
[Collection(MsSqlCollection.Name)]
public sealed class ReferenciasExternasTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private readonly Guid _tenant = MsSqlContainerFixture.ProjectedTenants[0];

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private string SystemOf(string suffix) => "R" + Unique.Replace('-', '_') + suffix;

    /// <summary>Un sistema del grupo que admite referencias a todo, sin instancias.</summary>
    internal static async Task<Guid> AddSystemAsync(MsSqlContainerFixture fixture, Guid tenant, string code)
    {
        await using var context = fixture.CreateContext(tenant);
        var data = new ExternalSystemData("SAP", SystemOrigin.GROUP, AcceptsReferences: true) { ObjectTypes = [new("OBJECT", "Objeto", true, ExternalObjectKinds.All)] };
        var system = ExternalSystem.Register(SystemCode.Create(code), data, Actor).Value;
        await new ExternalSystemRepository(context).AddAsync(system, Ct);
        await context.SaveChangesAsync(Ct);
        return system.ExternalSystemId;
    }

    /// <summary>Vincula el objeto con la clave, que es «sistema:código».</summary>
#pragma warning disable S107 // La base, el tenant, la clave y lo que se vincula.
    internal static async Task<Guid> LinkAsync(MsSqlContainerFixture fixture, Guid tenant, string key, ReferenceTarget target)
#pragma warning restore S107
    {
        await using var context = fixture.CreateContext(tenant);
        var linked = await BuildAsync(context, key, target);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        return linked;
    }

    private static async Task<Guid> BuildAsync(MdmDbContext context, string text, ReferenceTarget target)
    {
        var parts = text.Split(':');
        var key = new ExternalKey(parts[0], null, "OBJECT", parts[1]);
        var repository = new ExternalReferenceRepository(context);
        var linked = ExternalReference.Link(key, target, await repository.GetFactsAsync(key, target, Ct) with { KeyTaken = false }, Actor);
        linked.IsSuccess.Should().BeTrue(linked.IsFailure ? linked.Error : string.Empty);
        await repository.AddAsync(linked.Value, Ct);
        return linked.Value.ReferenceId;
    }

    internal static ReferenceTarget Of(ExternalObjectKinds kind, Guid id) => new(kind, id);

    private async Task<Guid> ServiceAsync(string code)
    {
        await using var context = Fixture.CreateContext(_tenant);
        var service = await ServiciosTest.DraftAsync(context, code);
        await new ServiceRepository(context).AddAsync(service, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        return service.ServiceId;
    }

    [Fact]
    public async Task Cada_objeto_vuelve_con_su_socio_y_las_de_un_servicio_solo_salen_con_el()
    {
        RequireSqlServer();
        var system = SystemOf("A");
        await AddSystemAsync(Fixture, _tenant, system);
        var site = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "RA" + Unique);
        var company = await UnidadesYRelacionesTest.SeedAsync(Fixture, _tenant, "RB" + Unique);
        await using var context = Fixture.CreateContext(_tenant);
        var role = await context.PartyRoles.Where(r => r.PartyId == company.Company).Select(r => r.Id).SingleAsync(Ct);
        var service = await ServiceAsync("RS" + Unique);
        await LinkAsync(Fixture, _tenant, system + ":1", Of(ExternalObjectKinds.Party, site.Party));
        await LinkAsync(Fixture, _tenant, system + ":2", Of(ExternalObjectKinds.Establishment, site.Establishment));
        await LinkAsync(Fixture, _tenant, system + ":3", Of(ExternalObjectKinds.PartyRole, role));
        var ofService = await LinkAsync(Fixture, _tenant, system + ":4", Of(ExternalObjectKinds.Service, service));
        var store = new ExternalReferenceReadStore(context);

        var rows = await store.ListAsync(new ReferenceFilter { SystemCode = system }, new ReferenceWindow(10, WithTotal: true), Ct);

        rows.TotalCount.Should().Be(3, "la del servicio pide otro permiso");
        rows.Items.Select(r => (r.ExternalKey, r.MdmObjectType, r.MdmObjectId, r.PartyId)).Should().BeEquivalentTo([
            ("1", "PARTY", site.Party, site.Party), ("2", "ESTABLISHMENT", site.Establishment, site.Party), ("3", "PARTY_ROLE", role, company.Company)]);
        (await store.ListAsync(new ReferenceFilter { PartyId = site.Party }, new ReferenceWindow(10), Ct)).Items.Should().HaveCount(2);
        (await store.ListAsync(new ReferenceFilter { ObjectKind = ExternalObjectKinds.Establishment, ObjectId = site.Establishment }, new ReferenceWindow(10), Ct)).Items.Should().ContainSingle();
        (await store.GetAsync(ofService, Ct)).Should().BeNull();
        (await store.ListOfServiceAsync(service, Ct)).Should().ContainSingle().Which.MdmObjectType.Should().Be("SERVICE");
        (await store.ListOfServiceAsync(Guid.NewGuid(), Ct)).Should().BeNull();
        var repository = new ExternalReferenceRepository(context);
        (await repository.GetAsync(ofService, null, Ct)).Should().BeNull();
        (await repository.GetAsync(ofService, service, Ct))!.Target.Id.Should().Be(service);

        await using var adversary = Fixture.CreateContext(MsSqlContainerFixture.ProjectedTenants[1]);
        (await new ExternalReferenceReadStore(adversary).ListAsync(new ReferenceFilter { PartyId = site.Party }, new ReferenceWindow(10), Ct)).Items.Should().BeEmpty();
    }

    [Fact]
    public async Task Una_clave_sin_instancia_tambien_es_unica_y_distingue_mayusculas()
    {
        RequireSqlServer();
        var system = SystemOf("B");
        await AddSystemAsync(Fixture, _tenant, system);
        var site = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "RC" + Unique);
        await LinkAsync(Fixture, _tenant, system + ":a1", Of(ExternalObjectKinds.Party, site.Party));
        await LinkAsync(Fixture, _tenant, system + ":A1", Of(ExternalObjectKinds.Party, site.Party));
        var service = await ServiceAsync("RT" + Unique);

        var again = () => LinkAsync(Fixture, _tenant, system + ":a1", Of(ExternalObjectKinds.Service, service));

        (await again.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.ExternalReferenceKey);
    }

    [Fact]
    public async Task Deja_de_casar_cuando_el_sistema_empieza_a_declarar_instancias()
    {
        RequireSqlServer();
        var system = SystemOf("C");
        await AddSystemAsync(Fixture, _tenant, system);
        var site = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "RD" + Unique);
        var id = await LinkAsync(Fixture, _tenant, system + ":1", Of(ExternalObjectKinds.Party, site.Party));
        await using var context = Fixture.CreateContext(_tenant);
        var store = new ExternalReferenceReadStore(context);
        (await store.GetAsync(id, Ct))!.Reconciled.Should().BeTrue();

        var systems = new ExternalSystemRepository(context);
        var changed = (await systems.GetAsync(system, Ct))!;
        changed.Change(changed.Data with { Instances = [new("PRD", "Producción", true)] }, Actor).IsSuccess.Should().BeTrue();
        await systems.UpdateAsync(changed, Ct);
        await context.SaveChangesAsync(Ct);

        (await store.GetAsync(id, Ct))!.Reconciled.Should().BeFalse();
        (await store.ListAsync(new ReferenceFilter { SystemCode = system, Reconciled = false }, new ReferenceWindow(5), Ct)).Items.Should().ContainSingle();
        (await store.ListAsync(new ReferenceFilter { SystemCode = system, Reconciled = true }, new ReferenceWindow(5), Ct)).Items.Should().BeEmpty();
    }

    [Theory]
    [InlineData("[PartyId] = NULL")]
    [InlineData("[ObjectKind] = 8")]
    [InlineData("[EstablishmentId] = NEWID(), [ObjectKind] = 1")]
    [InlineData("[ExternalObjectType] = 'NO_EXISTE'")]
    [InlineData("[SystemInstance] = 'NO_EXISTE'")]
    public async Task La_base_no_admite_una_referencia_que_no_apunte_a_un_objeto_y_a_un_tipo_del_catalogo(string change)
    {
        RequireSqlServer();
        var system = SystemOf("D");
        await AddSystemAsync(Fixture, _tenant, system);
        var site = await LugaresDeLlenadoTest.SeedAsync(Fixture, _tenant, "RE" + Unique);
        var id = await LinkAsync(Fixture, _tenant, system + ":1", Of(ExternalObjectKinds.Party, site.Party));
        await using var context = Fixture.CreateContext(_tenant);

#pragma warning disable EF1002 // El cambio es una constante de la prueba.
        var update = () => context.Database.ExecuteSqlRawAsync($"UPDATE [mdm].[ExternalReferences] SET {change} WHERE [Id] = {{0}}", [id], Ct);
#pragma warning restore EF1002

        (await update.Should().ThrowAsync<SqlException>()).Which.Number.Should().Be(547);
    }
}
