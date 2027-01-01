using FluentAssertions;
using Mdm.Application.Common;
using Mdm.Application.Parties.Queries;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;
using Mdm.Presentation.Http;

namespace Mdm.Presentation.IntegrationTest.Api;

/// <summary>Tabla código de error → estado HTTP y <c>code</c> público (contrato §4 y §5).</summary>
public sealed class ErrorMappingTest
{
    public static TheoryData<string, int, string> Table => new()
    {
        { DomainErrors.Validation.NameRequired, 400, "validation.failed" },
        { ApplicationErrors.Validation.PageSizeInvalid, 400, "validation.failed" },
        { ApplicationErrors.Validation.ExpectedVersionInvalid, 400, "validation.failed" },
        { ApplicationErrors.UserRequired, 401, "auth.user_required" },
        { DomainErrors.SuiteTenant.NotFound, 404, "common.not_found" },
        { PartyErrors.NotFound, 404, "common.not_found" },
        { DomainErrors.Geography.CountryNotFound, 404, "common.not_found" },
        { DomainErrors.Regional.CountryUnknown, 404, "common.not_found" },
        { DomainErrors.Regional.SettingsNotFound, 404, "common.not_found" },
        { DomainErrors.Validation.UnknownCurrency, 400, "validation.failed" },
        { PartyErrors.CodeNotUnique, 409, PartyErrors.CodeNotUnique },
        { PartyErrors.Archived, 409, PartyErrors.Archived },
        { PartyErrors.NotActive, 409, PartyErrors.NotActive },
        { ApplicationErrors.VersionMismatch, 412, "precondition.failed" },
        { DomainErrorStatusMapper.PreconditionRequired, 428, "precondition.required" },
    };

    [Theory]
    [MemberData(nameof(Table))]
    public void Cada_codigo_se_publica_con_su_estado_y_su_code(string error, int status, string code)
    {
        var found = DomainErrorStatusMapper.TryMap(error, out var spec);

        found.Should().BeTrue();
        spec.Status.Should().Be(status);
        spec.Code.Should().Be(code);
        spec.Title.Should().NotBeNullOrWhiteSpace();
        spec.Detail.Should().NotBeNullOrWhiteSpace();
    }

    /// <summary>Un código de Party sin fila en la tabla acabaría en 500: se recorren todos.</summary>
    [Fact]
    public void Todo_codigo_de_socio_de_negocio_tiene_estado_y_todo_validation_su_campo()
    {
        static IEnumerable<string> CodesOf(Type type) => type.GetFields().Where(f => f.IsLiteral).Select(f => (string)f.GetRawConstantValue()!);

        foreach (var code in CodesOf(typeof(PartyErrors)).Concat(CodesOf(typeof(PartyListErrors))))
        {
            DomainErrorStatusMapper.TryMap(code, out var spec).Should().BeTrue(code);
            spec.Status.Should().BeOneOf([400, 404, 409, 422], code);
        }

        CodesOf(typeof(PartyErrors.Validation)).Should().OnlyContain(c => DomainErrorStatusMapper.FieldOf(c) != "request");
    }

    [Theory]
    [InlineData("tenant.algo_nuevo")]
    [InlineData("algo.not_found")]
    [InlineData("")]
    public void Un_codigo_desconocido_no_se_adivina_por_subcadenas(string error)
    {
        DomainErrorStatusMapper.TryMap(error, out _).Should().BeFalse();
    }

    [Theory]
    [InlineData("validation.name_required", "name")]
    [InlineData("validation.page_size_invalid", "pageSize")]
    [InlineData("validation.unknown_currency", "currencyCodes")]
    [InlineData("validation.unknown_time_zone", "timeZones")]
    [InlineData("validation.currency_code_invalid", "code")]
    [InlineData("validation.currency_numeric_code_invalid", "numericCode")]
    [InlineData("validation.currency_minor_units_invalid", "minorUnits")]
    [InlineData("validation.un_ece_20_code_invalid", "unEce20Code")]
    [InlineData("validation.tax_codes_duplicate", "taxCodes")]
    [InlineData("validation.unit_dimension_invalid", "dimension")]
    [InlineData("validation.unit_factor_invalid", "conversion.factor")]
    [InlineData("validation.unknown_locale", "formatLocale")]
    [InlineData("validation.regla_futura", "request")]
    public void El_campo_de_validacion_sale_de_una_tabla(string error, string field)
    {
        DomainErrorStatusMapper.FieldOf(error).Should().Be(field);
    }
}
