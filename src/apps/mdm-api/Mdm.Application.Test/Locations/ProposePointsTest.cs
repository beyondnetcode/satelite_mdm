namespace Mdm.Application.Test.Locations;

using Moq;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Locations;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.DTOs;
using Mdm.Application.Locations.Queries;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>LO-12: qué sale hacia el geocodificador y cuándo no se le pregunta (ADR-MDM-004).</summary>
public sealed class ProposePointsTest
{
    private static readonly Guid Place = Guid.NewGuid();
    private static readonly PointLicenseDto License = new("GEO", "Proveedor", "Condiciones", null, "Datos de Proveedor");
    private static readonly PointProposalDto Proposal = new(-12.05m, -77.13m, "Address", "Av. Argentina 100");

    private static readonly ProposePointsQuery Query = new("PE", Place, new LocationAddressInput(" Av. Argentina 100 ")
    {
        Line2 = "Oficina 3",
        PostalCode = "07001",
        Reference = "Preguntar por Ana",
    });

    private readonly Mock<IGeocoder> _geocoder = new();
    private readonly Mock<ILocationReadStore> _store = new();
    private readonly Mock<IAddressReadStore> _addresses = new();
    private readonly ProposePointsQueryHandler _handler;

    public ProposePointsTest()
    {
        _geocoder.SetupGet(g => g.SourceCode).Returns("GEO");
        _geocoder.Setup(g => g.ProposeAsync(It.IsAny<GeocodeRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result<IReadOnlyList<PointProposalDto>>.Success([Proposal]));
        _store.Setup(s => s.FindStorableLicenseAsync("GEO", It.IsAny<CancellationToken>())).ReturnsAsync(License);
        Located("PE");
        _handler = new ProposePointsQueryHandler(_geocoder.Object, _store.Object, _addresses.Object, new(TimeProvider.System));
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private void Located(string? country)
    {
        static PlaceRefDto Ref(int level, string name) => new(Guid.NewGuid(), "AdministrativeDivision", "Active", level, name, null);
        var place = country is null ? null : new PlaceNodeDto(Ref(3, "Bellavista"), country, null, "PE/07/01/02", [Ref(0, "Perú"), Ref(1, "Callao")], 1);
        _addresses.Setup(a => a.DescribeAsync(It.IsAny<AddressLookup>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new AddressGeography(true, AddressFormat.Generic, place, IsAddressLevel: true));
    }

    private void NothingAsked() => _geocoder.Verify(g => g.ProposeAsync(It.IsAny<GeocodeRequest>(), It.IsAny<CancellationToken>()), Times.Never);

    [Fact]
    public async Task Envia_la_direccion_con_su_territorio_y_nunca_la_segunda_linea_ni_la_referencia()
    {
        var sent = new List<GeocodeRequest>();
        _geocoder.Setup(g => g.ProposeAsync(Capture.In(sent), It.IsAny<CancellationToken>())).ReturnsAsync(Result<IReadOnlyList<PointProposalDto>>.Success([Proposal]));

        var found = await _handler.Handle(Query, Ct);

        found.Value.Items.Should().Equal(Proposal);
        found.Value.License.Should().Be(License);
        var request = sent.Should().ContainSingle().Subject;
        request.CountryCode.Should().Be("PE");
        request.Text.Should().StartWith("Av. Argentina 100, ").And.ContainAll("Bellavista", "Callao", "07001").And.NotContainAny("Oficina", "Ana");
    }

    [Fact]
    public async Task Sin_lugar_vale_lo_que_se_escribio()
    {
        Located(null);

        (await _handler.Handle(Query with { GeoPlaceId = null, Address = new LocationAddressInput("Calle 1") { LocalityText = "Quito" } }, Ct)).IsSuccess.Should().BeTrue();

        _geocoder.Verify(g => g.ProposeAsync(It.Is<GeocodeRequest>(r => r.Text == "Calle 1, Quito"), It.IsAny<CancellationToken>()));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("OTRA")]
    public async Task Si_no_hay_proveedor_o_su_licencia_no_deja_conservar_no_se_le_pregunta(string? source)
    {
        _geocoder.SetupGet(g => g.SourceCode).Returns(source);

        (await _handler.Handle(Query, Ct)).Error.Should().Be(GeocodingErrors.NotConfigured);
        NothingAsked();
    }

    [Theory]
    [InlineData(null, AddressErrors.PlaceNotFound)]
    [InlineData("CL", AddressErrors.PlaceCountryMismatch)]
    public async Task Un_lugar_que_no_existe_o_de_otro_pais_no_se_consulta(string? country, string error)
    {
        Located(country);

        (await _handler.Handle(Query, Ct)).Error.Should().Be(error);
        NothingAsked();
    }

    [Fact]
    public async Task El_fallo_del_proveedor_llega_con_su_codigo()
    {
        _geocoder.Setup(g => g.ProposeAsync(It.IsAny<GeocodeRequest>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result<IReadOnlyList<PointProposalDto>>.Failure(GeocodingErrors.Unavailable));

        (await _handler.Handle(Query, Ct)).Error.Should().Be(GeocodingErrors.Unavailable);
    }

    [Fact]
    public void Hacen_falta_pais_y_direccion()
    {
        static IEnumerable<string> Errors(ProposePointsQuery query) => new ProposePointsQueryValidator().Validate(query).Errors.Select(e => e.ErrorMessage);

        Errors(Query with { CountryCode = "Peru" }).Should().Contain(PartyErrors.Validation.CountryCodeInvalid);
        Errors(Query with { GeoPlaceId = Guid.Empty }).Should().Contain(AddressErrors.Validation.GeoPlaceIdInvalid);
        Errors(Query with { Address = new LocationAddressInput(null) }).Should().Contain(AddressErrors.Validation.Line1Required);
        Errors(Query).Should().BeEmpty();
    }
}
