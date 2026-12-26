namespace Mdm.Application.Test.Reference;

using Moq;
using Mdm.Application.Common;
using Mdm.Application.Common.Exceptions;
using Mdm.Application.Reference.Commands;
using Mdm.Application.Test.Support;
using Mdm.Domain.Regional;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

public sealed class SaveCountrySettingsHandlerTest : HandlerFixture
{
    private static readonly CountryCode Chile = CountryCode.Find("CL")!;
    private static readonly RegionalSettingsInput Input = new(["CLP", "USD"], ["America/Santiago"], "es-CL", "metric", 1, "h23");

    private readonly Mock<ICountrySettingsRepository> _regions = new();

    public SaveCountrySettingsHandlerTest()
    {
        _regions.Setup(r => r.CurrenciesExistAsync(It.IsAny<IReadOnlyList<string>>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
    }

    [Fact]
    public async Task Declarar_guarda_la_version_1_y_deja_un_asiento_del_pais()
    {
        var result = await SendAsync(expected: null);

        result.Value.Should().Be(new SavedCountrySettings(Chile.GetValue(), 1, Declared: true));
        _regions.Verify(r => r.AddAsync(It.IsAny<CountrySettings>(), It.IsAny<CancellationToken>()), Times.Once);
        var entry = Appended.Should().ContainSingle().Subject;
        entry.Action.Should().Be(AuditActions.CountrySettingsDeclared);
        entry.CountryCode.Should().Be(Chile.GetValue());
        entry.OrganizationId.Should().BeNull();
        entry.ActorId.Should().Be(TenantMother.ActorName);
    }

    [Fact]
    public async Task Cambiar_guarda_la_version_siguiente()
    {
        HasRegion();

        var result = await SendAsync(expected: 1);

        result.Value.Should().Be(new SavedCountrySettings(Chile.GetValue(), 2, Declared: false));
        _regions.Verify(r => r.UpdateAsync(It.IsAny<CountrySettings>(), It.IsAny<CancellationToken>()), Times.Once);
        Appended.Should().ContainSingle().Which.Action.Should().Be(AuditActions.CountrySettingsChanged);
    }

    [Theory]
    [InlineData(true, null)]
    [InlineData(true, 9L)]
    [InlineData(false, 1L)]
    public async Task Una_precondicion_que_no_coincide_es_version_mismatch(bool declared, long? expected)
    {
        if (declared)
        {
            HasRegion();
        }

        var result = await SendAsync(expected);

        result.Error.Should().Be(ApplicationErrors.VersionMismatch);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Un_codigo_que_no_es_de_un_pais_es_country_unknown()
    {
        var result = await SendAsync(null, Input, "ZZ");

        result.Error.Should().Be(DomainErrors.Regional.CountryUnknown);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Una_moneda_que_no_esta_en_el_catalogo_se_rechaza()
    {
        _regions.Setup(r => r.CurrenciesExistAsync(It.IsAny<IReadOnlyList<string>>(), It.IsAny<CancellationToken>())).ReturnsAsync(false);

        var result = await SendAsync(expected: null);

        result.Error.Should().Be(DomainErrors.Validation.UnknownCurrency);
        VerifyNotSaved();
    }

    [Fact]
    public async Task Unos_valores_invalidos_no_llegan_a_consultar_el_catalogo()
    {
        var result = await SendAsync(null, Input with { WeekStart = 3 });

        result.Error.Should().Be(DomainErrors.Validation.WeekStartInvalid);
        _regions.Verify(r => r.CurrenciesExistAsync(It.IsAny<IReadOnlyList<string>>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Sin_usuario_no_se_guarda()
    {
        CurrentUser.SetupGet(u => u.ActorId).Returns((string?)null);

        (await SendAsync(expected: null)).Error.Should().Be(ApplicationErrors.UserRequired);
        VerifyNotSaved();
    }

    [Theory]
    [InlineData(DuplicateKeyConflictException.CountrySettings)]
    [InlineData(DuplicateKeyConflictException.CountrySettingsCurrency)]
    [InlineData(DuplicateKeyConflictException.CountrySettingsTimeZone)]
    public async Task Si_otra_persona_guardo_a_la_vez_es_version_mismatch(string constraint)
    {
        SaveThrows(new DuplicateKeyConflictException(constraint));

        (await SendAsync(expected: null)).Error.Should().Be(ApplicationErrors.VersionMismatch);
    }

    private void HasRegion()
    {
        var region = CountrySettings.Declare(Chile, RegionalSettings.Create(Input).Value, ActorId.Create("carga-inicial")).Value;
        _regions.Setup(r => r.GetAsync(It.Is<CountryCode>(c => c.GetValue() == "CL"), It.IsAny<CancellationToken>())).ReturnsAsync(region);
    }

    private Task<Result<SavedCountrySettings>> SendAsync(long? expected) => SendAsync(expected, Input);

    private Task<Result<SavedCountrySettings>> SendAsync(long? expected, RegionalSettingsInput input, string country = "CL") =>
        new SaveCountrySettingsCommandHandler(_regions.Object, UnitOfWork.Object, Audit)
            .Handle(new SaveCountrySettingsCommand(country, expected, input), CancellationToken.None);

    private void VerifyNotSaved()
    {
        UnitOfWork.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
        Appended.Should().BeEmpty();
    }
}
