using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Mdm.Presentation.Security;

namespace Mdm.Presentation.IntegrationTest.Security;

/// <summary>
/// <c>IBranchContext</c> desde la cabecera: sin petición o sin cabecera no acota; con un GUID, esa sede; con
/// una cabecera inválida (que el filtro ya habría rechazado), el GUID vacío, que ninguna sede tiene.
/// </summary>
public sealed class HttpContextBranchContextTest
{
    private static HttpContextBranchContext ContextWith(string? header)
    {
        var http = new DefaultHttpContext();
        if (header is not null)
        {
            http.Request.Headers[BranchHeader.Name] = header;
        }

        return new HttpContextBranchContext(new HttpContextAccessor { HttpContext = http });
    }

    [Fact]
    public void Sin_peticion_no_acota() =>
        new HttpContextBranchContext(new HttpContextAccessor()).SelectedBranchId.Should().BeNull();

    [Fact]
    public void Sin_cabecera_no_acota() => ContextWith(null).SelectedBranchId.Should().BeNull();

    [Fact]
    public void Con_un_guid_acota_a_esa_sede()
    {
        var branch = Guid.NewGuid();

        ContextWith(branch.ToString()).SelectedBranchId.Should().Be(branch);
    }

    [Fact]
    public void Con_una_cabecera_invalida_falla_cerrado_con_el_guid_vacio() =>
        ContextWith("no-es-un-guid").SelectedBranchId.Should().Be(Guid.Empty);
}
