using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Primitives;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.IntegrationTest.Security;

/// <summary>
/// Lector de <c>X-Branch-Id</c>: ausente o vacía es «sin sede»; un GUID no vacío es esa sede; lo que no es GUID,
/// el GUID vacío y varios valores distintos son inválidos (400 en la API).
/// </summary>
public sealed class BranchHeaderTest
{
    private static readonly Guid Branch = Guid.Parse("5ede0000-1111-4111-8111-000000000001");
    private static readonly Guid Other = Guid.Parse("5ede0000-2222-4222-8222-000000000002");

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(" , ")]
    public void Vacia_es_sin_sede(string value) =>
        BranchHeader.Parse(new StringValues(value)).Should().Be(BranchHeaderValue.Absent);

    [Fact]
    public void Ausente_es_sin_sede() =>
        BranchHeader.Parse(StringValues.Empty).Should().Be(BranchHeaderValue.Absent);

    [Theory]
    [InlineData("5ede0000-1111-4111-8111-000000000001")]
    [InlineData("  5EDE0000-1111-4111-8111-000000000001  ")]
    [InlineData("{5ede0000-1111-4111-8111-000000000001}")]
    [InlineData("5ede0000111141118111000000000001")]
    public void Un_guid_valido_selecciona_esa_sede(string value)
    {
        var result = BranchHeader.Parse(new StringValues(value));

        result.IsValid.Should().BeTrue();
        result.BranchId.Should().Be(Branch);
    }

    [Theory]
    [InlineData("sede-lima")]
    [InlineData("123")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    [InlineData("5ede0000-1111-4111-8111-00000000000")]
    public void Lo_que_no_es_un_guid_no_vacio_es_invalido(string value) =>
        BranchHeader.Parse(new StringValues(value)).Should().Be(BranchHeaderValue.Invalid);

    [Fact]
    public void Repetida_con_valores_distintos_es_invalida() =>
        BranchHeader.Parse(new StringValues([Branch.ToString(), Other.ToString()])).IsValid.Should().BeFalse();

    [Fact]
    public void Separada_por_comas_con_valores_distintos_es_invalida() =>
        BranchHeader.Parse(new StringValues($"{Branch}, {Other}")).IsValid.Should().BeFalse();

    [Fact]
    public void Repetida_con_el_mismo_guid_no_es_ambigua()
    {
        var result = BranchHeader.Parse(new StringValues([Branch.ToString(), Branch.ToString("N"), string.Empty]));

        result.Should().Be(BranchHeaderValue.Of(Branch));
    }

    [Fact]
    public void Un_valor_valido_y_otro_invalido_es_invalida() =>
        BranchHeader.Parse(new StringValues([Branch.ToString(), "otra"])).IsValid.Should().BeFalse();

    [Fact]
    public void Lee_la_cabecera_de_la_peticion()
    {
        var http = new DefaultHttpContext();
        http.Request.Headers[BranchHeader.Name] = Branch.ToString();

        BranchHeader.Read(http.Request).Should().Be(BranchHeaderValue.Of(Branch));
        BranchHeader.Read(new DefaultHttpContext().Request).Should().Be(BranchHeaderValue.Absent);
    }

    [Fact]
    public void La_cabecera_se_llama_x_branch_id() => BranchHeader.Name.Should().Be("X-Branch-Id");
}
