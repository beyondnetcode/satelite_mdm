namespace Mdm.Application.Reference;

using BeyondNetCode.Shell.Ddd;
using FluentValidation;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Regional;
using Mdm.Domain.Units;

/// <summary>Código tributario recibido: el país y su código, todavía sin comprobar.</summary>
public sealed record UnitTaxCodeInput(string? CountryCode, string? Code);

/// <summary>Equivalencia recibida. El factor llega como texto para no redondearlo.</summary>
public sealed record UnitConversionInput(string? ReferenceUnEce20Code, string? Factor);

/// <summary>Datos de una unidad recibidos. Lo ausente queda sin valor: la escritura reemplaza la unidad entera.</summary>
public sealed record UnitOfMeasureInput(string? Name)
{
    public string? UnEce20Code { get; init; }

    public IReadOnlyList<UnitTaxCodeInput?>? TaxCodes { get; init; }

    public string? Dimension { get; init; }

    public string? MeasurementSystem { get; init; }

    public UnitConversionInput? Conversion { get; init; }

    internal UnitOfMeasureData ToData() => new((Name ?? string.Empty).Trim())
    {
        UnEce20Code = Normalize(UnEce20Code) is { Length: > 0 } code ? code : null,
        TaxCodes = [.. (TaxCodes ?? []).Select(t => new UnitTaxCode(Normalize(t?.CountryCode), Normalize(t?.Code)))],
        Dimension = Find<UnitDimension>(Dimension),
        MeasurementSystem = Find<MeasurementSystem>(MeasurementSystem),
        Conversion = Conversion is null ? null : new UnitConversion(Normalize(Conversion.ReferenceUnEce20Code), UnitConversion.ParseFactor(Conversion.Factor)),
    };

    /// <summary>El valor con ese literal exacto del contrato; nulo si no hay.</summary>
    internal static T? Find<T>(string? name) where T : DomainEnumeration =>
        DomainEnumeration.GetAll<T>().FirstOrDefault(e => string.Equals(e.Name, name, StringComparison.Ordinal));

    private static string Normalize(string? value) => (value ?? string.Empty).Trim().ToUpperInvariant();
}

internal sealed class UnitOfMeasureInputValidator : AbstractValidator<UnitOfMeasureInput>
{
    public UnitOfMeasureInputValidator()
    {
        RuleFor(u => u.Dimension).MustHold(v => IsMissing<UnitDimension>(v) ? UnitOfMeasureErrors.Validation.DimensionInvalid : null);
        RuleFor(u => u.MeasurementSystem).MustHold(v => IsMissing<MeasurementSystem>(v) ? DomainErrors.Validation.MeasurementSystemInvalid : null);
        RuleFor(u => u).MustHold(u => UnitDetails.Create(u.ToData()).FirstErrorCode());
    }

    /// <summary>Un literal desconocido no es lo mismo que ninguno.</summary>
    private static bool IsMissing<T>(string? name) where T : DomainEnumeration => name is not null && UnitOfMeasureInput.Find<T>(name) is null;
}
