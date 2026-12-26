using FluentAssertions;
using Mdm.Domain.Geography;

namespace Mdm.Domain.Test.Geography;

public sealed class GeographyTextTest
{
    [Theory]
    [InlineData("Áncash", "ANCASH")]
    [InlineData("  Ñuñoa ", "NUNOA")]
    [InlineData("Viña   del\tMar", "VINA DEL MAR")]
    [InlineData("O'Higgins", "O'HIGGINS")]
    [InlineData("São Paulo", "SAO PAULO")]
    public void Un_nombre_se_busca_sin_tildes_ni_mayusculas_ni_espacios_de_mas(string name, string expected) =>
        GeographyText.NormalizeName(name).Should().Be(expected);

    [Theory]
    [InlineData("pe cll", "PECLL")]
    [InlineData(" 150122 ", "150122")]
    public void Un_codigo_va_en_mayusculas_y_sin_espacios(string value, string expected) =>
        GeographyText.NormalizeCode(value).Should().Be(expected);

    [Theory]
    [InlineData("SAN JUAN DE MIRAFLORES", "MIRA", true)]
    [InlineData("MIRAFLORES", "MIRA", true)]
    [InlineData("MIRAFLORES", "FLORES", false)]
    public void Por_prefijo_vale_el_comienzo_de_cualquier_palabra(string name, string term, bool expected) =>
        GeographyText.Matches(name, term, contains: false).Should().Be(expected);

    [Fact]
    public void Con_contiene_vale_cualquier_parte() =>
        GeographyText.Matches("MIRAFLORES", "FLORES", contains: true).Should().BeTrue();

    [Fact]
    public void Un_literal_del_contrato_solo_se_reconoce_escrito_igual()
    {
        GeographyLiterals.Find<PlaceType>("AdministrativeDivision").Should().Be(PlaceType.AdministrativeDivision);
        GeographyLiterals.Find<PlaceType>("administrativedivision").Should().BeNull();
        GeographyLiterals.Find<PlaceStatus>(null).Should().BeNull();
    }
}
