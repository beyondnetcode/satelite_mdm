using FluentAssertions;
using Mdm.Application.Common.Exceptions;
using Mdm.Domain.Regional;
using Mdm.Infrastructure.IntegrationTest.Infrastructure;
using Mdm.Infrastructure.Persistence;

namespace Mdm.Infrastructure.IntegrationTest;

/// <summary>
/// Escrituras del catálogo de monedas (D-108) contra SQL Server real. La base se comparte: lo que estas pruebas registran termina
/// desactivado y las monedas de la carga inicial no se tocan.
/// </summary>
[Collection(MsSqlCollection.Name)]
public sealed class MonedasTest(MsSqlContainerFixture fixture) : MsSqlTestBase(fixture)
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static Currency New(string code, string numericCode) =>
        Currency.Register(CurrencyCode.Create(code), new CurrencyData(numericCode, "Moneda de prueba", 2), Actor).Value;

    [Fact]
    public async Task Se_registra_se_cambia_y_se_desactiva()
    {
        RequireSqlServer();
        await SaveNewAsync(New("QQA", "991"));

        await using (var context = Fixture.CreateContext())
        {
            var repository = new CurrencyRepository(context);
            var currency = (await repository.GetAsync("QQA", Ct))!;
            currency.Change(new CurrencyData("992", "Cambiada", 0), Actor).IsSuccess.Should().BeTrue();
            currency.Deactivate(inUse: false, Actor).IsSuccess.Should().BeTrue();
            await repository.UpdateAsync(currency, Ct);
            await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
        }

        await using var read = Fixture.CreateContext();
        var stored = (await new ReferenceReadStore(read).ListCurrenciesAsync(includeInactive: true, Ct)).Single(c => c.Code == "QQA");
        stored.Should().BeEquivalentTo(new { NumericCode = "992", Name = "Cambiada", MinorUnits = 0, IsActive = false, Version = 3L });
        (await new CurrencyRepository(read).IsNumericCodeTakenAsync("992", "QQZ", Ct)).Should().BeTrue();
        (await new CurrencyRepository(read).IsNumericCodeTakenAsync("992", "QQA", Ct)).Should().BeFalse();
    }

    [Theory]
    [InlineData("PEN", "993", DuplicateKeyConflictException.CurrencyCode)]
    [InlineData("QQB", "604", DuplicateKeyConflictException.CurrencyNumericCode)]
    public async Task El_motor_no_deja_repetir_el_codigo_ni_el_numero(string code, string numericCode, string constraint)
    {
        RequireSqlServer();

        var act = () => SaveNewAsync(New(code, numericCode));

        (await act.Should().ThrowAsync<DuplicateKeyConflictException>()).Which.Constraint.Should().Be(constraint);
    }

    [Fact]
    public async Task Dos_cambios_a_la_vez_no_se_pisan()
    {
        RequireSqlServer();
        await SaveNewAsync(New("QQC", "994"));
        await using var first = Fixture.CreateContext();
        await using var second = Fixture.CreateContext();
        var mine = (await new CurrencyRepository(first).GetAsync("QQC", Ct))!;
        var theirs = (await new CurrencyRepository(second).GetAsync("QQC", Ct))!;
        await DeactivateAsync(second, theirs);

        var act = () => DeactivateAsync(first, mine);

        await act.Should().ThrowAsync<ConcurrencyConflictException>();
    }

    [Fact]
    public async Task Un_pais_usa_sus_monedas_y_no_admite_una_desactivada()
    {
        RequireSqlServer();
        await using var context = Fixture.CreateContext();
        var currencies = new CurrencyRepository(context);
        var countries = new CountrySettingsRepository(context);

        (await currencies.IsInUseAsync("PEN", Ct)).Should().BeTrue();
        (await currencies.IsInUseAsync("PAB", Ct)).Should().BeFalse();
        (await countries.CurrenciesExistAsync(["PEN", "USD"], Ct)).Should().BeTrue();
        (await countries.CurrenciesExistAsync(["PEN", "PAB"], Ct)).Should().BeFalse("PAB está desactivada");
    }

    private static async Task DeactivateAsync(MdmDbContext context, Currency currency)
    {
        currency.Deactivate(inUse: false, Actor).IsSuccess.Should().BeTrue();
        await new CurrencyRepository(context).UpdateAsync(currency, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }

    private async Task SaveNewAsync(Currency currency)
    {
        await using var context = Fixture.CreateContext();
        await new CurrencyRepository(context).AddAsync(currency, Ct);
        await new SqlServerUnitOfWork(context).SaveChangesAsync(Ct);
    }
}
