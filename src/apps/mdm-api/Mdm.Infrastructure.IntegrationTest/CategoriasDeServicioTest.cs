using FluentAssertions;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.ServiceCategories;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Las categorías de servicio (D-110) contra SQL Server real. La base se comparte: las de la carga inicial no se tocan.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class CategoriasDeServicioTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static ServiceCategory New(string code) =>
        ServiceCategory.Register(new NewServiceCategory(CategoryCode.Create(code), Name.Create("Categoría de prueba"), CategoryStatus.Inactive), Actor).Value;

    [Fact]
    public async Task La_carga_inicial_trae_las_ocho_del_prototipo_y_Seguros_desactivada()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var store = new ReferenceReadStore(context);

        var seeded = (await store.ListServiceCategoriesAsync(includeInactive: true, Ct)).Where(c => !c.Code.StartsWith("QQ_", StringComparison.Ordinal)).ToList();

        seeded.Select(c => c.Code).Should().Equal("AGENCY", "CUSTOMS", "DOCUMENTATION", "INSURANCE", "OTHER", "PORT_TERMINAL", "TRANSPORT", "WAREHOUSING");
        seeded.Where(c => !c.IsActive).Should().ContainSingle().Which.Code.Should().Be("INSURANCE");
        seeded.Should().OnlyContain(c => c.Audit == new AuditDto(null, null, null, null));
        (await store.ListServiceCategoriesAsync(includeInactive: false, Ct)).Should().NotContain(c => c.Code == "INSURANCE");
    }

    [Fact]
    public async Task Se_guarda_y_se_cambia_con_su_auditoria()
    {
        RequireSqlServer();
        await SaveNewAsync(New("QQ_UNO"));
        var created = (await ReadAsync("QQ_UNO"))!;
        (created.IsActive, created.Version, created.Audit.CreatedBy, created.Audit.UpdatedBy).Should().Be((false, 1, Actor.GetValue(), null));

        await ChangeAsync("QQ_UNO");

        var changed = (await ReadAsync("QQ_UNO"))!;
        (changed.Name, changed.IsActive, changed.Version, changed.Audit.UpdatedBy).Should().Be(("Otro nombre", true, 2, Actor.GetValue()));
        changed.Audit.CreatedAt.Should().Be(created.Audit.CreatedAt);
    }

    [Fact]
    public async Task Cambiar_una_de_la_carga_inicial_no_le_inventa_quien_la_creo_ni_le_quita_la_descripcion()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        await using var transaction = await context.Database.BeginTransactionAsync(Ct);
        var repository = new ServiceCategoryRepository(context);
        var category = (await repository.GetAsync("INSURANCE", Ct))!;

        category.Activate(Actor).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(category, Ct);
        await context.SaveChangesAsync(Ct);

        var read = (await new ReferenceReadStore(context).GetServiceCategoryAsync("INSURANCE", Ct))!;
        read.Description.Should().StartWith("Desactivada");
        (read.Audit.CreatedAt, read.Audit.CreatedBy, read.Audit.UpdatedBy).Should().Be((null, null, Actor.GetValue()));
        await transaction.RollbackAsync(Ct);
    }

    [Fact]
    public async Task El_motor_no_deja_repetir_el_codigo_y_dos_cambios_a_la_vez_no_se_pisan()
    {
        RequireSqlServer();
        var repeated = () => SaveNewAsync(New("CUSTOMS"));
        (await repeated.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.ServiceCategoryCode);

        await SaveNewAsync(New("QQ_DOS"));
        await using var first = Fixture.CreateContext();
        var mine = (await new ServiceCategoryRepository(first).GetAsync("QQ_DOS", Ct))!;
        await ChangeAsync("QQ_DOS");
        mine.Activate(Actor).IsSuccess.Should().BeTrue();
        await new ServiceCategoryRepository(first).UpdateAsync(mine, Ct);

        var act = () => new SqlServerUnitOfWork(first).SaveChangesAsync(Ct);

        await act.Should().ThrowAsync<ConcurrencyConflictException>();
    }

    private async Task<ServiceCategoryDto?> ReadAsync(string code)
    {
        await using var context = Fixture.CreateContext();
        return await new ReferenceReadStore(context).GetServiceCategoryAsync(code, Ct);
    }

    private async Task ChangeAsync(string code)
    {
        await using var context = Fixture.CreateContext();
        var repository = new ServiceCategoryRepository(context);
        var category = (await repository.GetAsync(code, Ct))!;
        category.Change(Name.Create("Otro nombre"), CategoryStatus.Active, Actor).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(category, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    private async Task SaveNewAsync(ServiceCategory category)
    {
        await using var context = Fixture.CreateContext();
        await new ServiceCategoryRepository(context).AddAsync(category, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }
}
