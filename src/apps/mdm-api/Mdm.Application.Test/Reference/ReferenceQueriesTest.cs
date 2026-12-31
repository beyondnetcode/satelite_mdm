namespace Mdm.Application.Test.Reference;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Reference.DTOs;
using Mdm.Application.Reference.Queries;
using Mdm.Domain.Kernel;

public sealed class ReferenceQueriesTest
{
    private readonly Mock<IReferenceReadStore> _store = new();

    public ReferenceQueriesTest()
    {
        _store.Setup(s => s.ListCountriesAsync(It.IsAny<CancellationToken>())).ReturnsAsync(
        [
            new(Guid.NewGuid(), "BR", "BRA", "076", "Brasil", "Brazil", "Active", 1),
            new(Guid.NewGuid(), "PE", "PER", "604", "Perú", "Peru", "Active", 1),
            new(Guid.NewGuid(), "AN", "ANT", "530", "Antillas Neerlandesas", null, "Historical", 1),
        ]);
    }

    [Theory]
    [InlineData(null, null, "BR,PE,AN")]
    [InlineData(null, "  ", "BR,PE,AN")]
    [InlineData(null, "peru", "PE")]
    [InlineData(null, "BRAZIL", "BR")]
    [InlineData(null, "per", "PE")]
    [InlineData(null, "604", "PE")]
    [InlineData("Historical", null, "AN")]
    [InlineData("Active", "ant", "")]
    public async Task Los_paises_se_filtran_por_estado_nombre_o_codigo_sin_tildes(string? status, string? search, string expected)
    {
        var result = await new ListCountriesQueryHandler(_store.Object).Handle(new ListCountriesQuery(status, search), CancellationToken.None);

        string.Join(',', result.Value.Select(c => c.Alpha2)).Should().Be(expected);
    }

    [Theory]
    [InlineData("active", null, ApplicationErrors.Validation.StatusInvalid)]
    [InlineData("Merged", null, ApplicationErrors.Validation.StatusInvalid)]
    [InlineData(null, 101, ApplicationErrors.Validation.SearchTooLong)]
    public void Un_filtro_invalido_se_rechaza(string? status, int? searchLength, string error)
    {
        var query = new ListCountriesQuery(status, searchLength is { } length ? new string('a', length) : null);

        new ListCountriesQueryValidator().Validate(query).Errors.Should().ContainSingle().Which.ErrorMessage.Should().Be(error);
    }

    [Fact]
    public async Task Un_pais_que_MDM_no_tiene_es_country_not_found()
    {
        var result = await new GetCountryQueryHandler(_store.Object, new(TimeProvider.System)).Handle(new GetCountryQuery("XX"), CancellationToken.None);

        result.Error.Should().Be(DomainErrors.Geography.CountryNotFound);
    }

    [Fact]
    public async Task Un_pais_sin_configuracion_regional_es_settings_not_found()
    {
        var result = await new GetCountrySettingsQueryHandler(_store.Object).Handle(new GetCountrySettingsQuery("ES"), CancellationToken.None);

        result.Error.Should().Be(DomainErrors.Regional.SettingsNotFound);
    }
}
