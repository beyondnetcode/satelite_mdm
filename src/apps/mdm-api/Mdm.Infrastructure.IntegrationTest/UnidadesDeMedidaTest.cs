using FluentAssertions;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Regional;
using Mdm.Domain.Units;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>Escrituras de las unidades de medida (D-109) contra SQL Server real. La base se comparte: las de la carga inicial no se tocan.</summary>
[Collection(MsSqlCollection.Name)]
public sealed class UnidadesDeMedidaTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static readonly UnitOfMeasureData Data = new("Unidad de prueba")
    {
        UnEce20Code = "QQ1",
        TaxCodes = [new UnitTaxCode("CL", "01"), new UnitTaxCode("PE", "QQ")],
        Dimension = UnitDimension.Mass,
        MeasurementSystem = MeasurementSystem.Imperial,
        Conversion = new UnitConversion("KGM", 1234567890123.123456789012345m),
    };

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static UnitOfMeasure New(string code) =>
        UnitOfMeasure.Register(new NewUnitOfMeasure(UnitCode.Create(code), Data, UnitStatus.Inactive), Actor).Value;

    [Fact]
    public async Task Se_guarda_con_el_factor_exacto_y_un_cambio_reemplaza_los_codigos_de_cada_pais()
    {
        RequireSqlServer();
        await SaveNewAsync(New("QQ_UNO"));
        var created = (await ReadAsync("QQ_UNO"))!;
        created.Factor.Should().Be(1234567890123.123456789012345m);
        created.TaxCodes.Select(t => (t.CountryCode, t.Code)).Should().Equal(("CL", "01"), ("PE", "QQ"));
        (created.Dimension, created.MeasurementSystem, created.Audit.CreatedBy).Should().Be(("mass", "imperial", Actor.GetValue()));

        await ChangeAsync("QQ_UNO", Data with
        {
            TaxCodes = [new UnitTaxCode("PE", "RR"), new UnitTaxCode("EC", "9")],
            Dimension = UnitDimension.Count,
            MeasurementSystem = null,
            Conversion = null,
        });

        var changed = (await ReadAsync("QQ_UNO"))!;
        changed.TaxCodes.Select(t => (t.CountryCode, t.Code)).Should().Equal(("EC", "9"), ("PE", "RR"));
        changed.Should().BeEquivalentTo(new { Dimension = "count", MeasurementSystem = (string?)null, ReferenceUnEce20Code = (string?)null, Factor = (decimal?)null, Version = 2L });
        changed.Audit.CreatedAt.Should().Be(created.Audit.CreatedAt);
        changed.Audit.UpdatedBy.Should().Be(Actor.GetValue());
    }

    [Fact]
    public async Task Cambiar_una_de_la_carga_inicial_no_le_inventa_quien_la_creo_ni_le_quita_la_descripcion()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        await using var transaction = await context.Database.BeginTransactionAsync(Ct);
        var repository = new UnitOfMeasureRepository(context);
        var row = context.UnitsOfMeasure.Single(u => u.Code == "POUND");
        row.Description = "Libra internacional";
        var unit = (await repository.GetAsync("POUND", Ct))!;

        unit.Change(unit.Data with { Name = "Libra avoirdupois" }, null, Actor).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(unit, Ct);
        await context.SaveChangesAsync(Ct);

        var read = (await new ReferenceReadStore(context).GetUnitOfMeasureAsync("POUND", Ct))!;
        (read.Name, read.Description, read.Factor).Should().Be(("Libra avoirdupois", "Libra internacional", 0.45359237m));
        (read.Audit.CreatedAt, read.Audit.CreatedBy, read.Audit.UpdatedBy).Should().Be((null, null, Actor.GetValue()));
        await transaction.RollbackAsync(Ct);
    }

    [Fact]
    public async Task El_motor_no_deja_repetir_el_codigo_y_dos_cambios_a_la_vez_no_se_pisan()
    {
        RequireSqlServer();
        var repeated = () => SaveNewAsync(New("TONNE"));
        (await repeated.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(DuplicateKeyConflictException.UnitOfMeasureCode);

        await SaveNewAsync(New("QQ_DOS"));
        await using var first = Fixture.CreateContext();
        var mine = (await new UnitOfMeasureRepository(first).GetAsync("QQ_DOS", Ct))!;
        await ChangeAsync("QQ_DOS", Data);
        mine.Activate(Actor).IsSuccess.Should().BeTrue();
        await new UnitOfMeasureRepository(first).UpdateAsync(mine, Ct);

        var act = () => new SqlServerUnitOfWork(first).SaveChangesAsync(Ct);

        await act.Should().ThrowAsync<ConcurrencyConflictException>();
    }

    private async Task<Mdm.Application.Reference.DTOs.UnitOfMeasureDto?> ReadAsync(string code)
    {
        await using var context = Fixture.CreateContext();
        return await new ReferenceReadStore(context).GetUnitOfMeasureAsync(code, Ct);
    }

    private async Task ChangeAsync(string code, UnitOfMeasureData data)
    {
        await using var context = Fixture.CreateContext();
        var repository = new UnitOfMeasureRepository(context);
        var unit = (await repository.GetAsync(code, Ct))!;
        unit.Change(data, null, Actor).IsSuccess.Should().BeTrue();
        await repository.UpdateAsync(unit, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    private async Task SaveNewAsync(UnitOfMeasure unit)
    {
        await using var context = Fixture.CreateContext();
        await new UnitOfMeasureRepository(context).AddAsync(unit, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }
}
