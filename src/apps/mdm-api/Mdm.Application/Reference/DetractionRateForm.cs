namespace Mdm.Application.Reference;

using System.Globalization;
using Mdm.Application.Common;
using Mdm.Domain.Kernel;
using Mdm.Domain.TaxCatalogs;

/// <summary>Un tramo tal como llega: sin «hasta», es indefinido.</summary>
public sealed record DetractionRateInput(decimal? RatePercent, DateOnly? ValidFrom, DateOnly? ValidTo);

/// <summary>La forma de los tramos (400), con el campo y la posición del que está mal. Si la tasa vale y si se pisan (422) lo dice el dominio.</summary>
internal static class DetractionRateForm
{
    private const string Field = "rates";

    /// <summary>Los tramos, o vacíos si no llegan y no son obligatorios.</summary>
    public static Result<RateSchedule> Read(IReadOnlyList<DetractionRateInput?>? rates, bool required)
    {
        if (rates is null)
        {
            return required ? Fail(Field, TaxCatalogErrors.Validation.Required) : Result<RateSchedule>.Success(RateSchedule.Empty);
        }

        if (rates.Count > RateSchedule.MaxRates)
        {
            return Fail(Field, TaxCatalogErrors.Validation.TooManyRates);
        }

        var (row, broken) = rates.Select((rate, index) => (index, Broken: Check(rate))).FirstOrDefault(r => r.Broken is not null);
        return broken is { } found
            ? Fail(string.Create(CultureInfo.InvariantCulture, $"{Field}[{row}].{found.Field}"), found.Error)
            : Result<RateSchedule>.Success(RateSchedule.Create(rates.Select(r => new DetractionRate(r!.RatePercent!.Value, new Validity(r.ValidFrom!.Value, r.ValidTo)))));
    }

    private static (string Field, string Error)? Check(DetractionRateInput? rate)
    {
        if (rate?.RatePercent is null)
        {
            return ("ratePercent", TaxCatalogErrors.Validation.Required);
        }

        if (rate.ValidFrom is null)
        {
            return ("validFrom", TaxCatalogErrors.Validation.Required);
        }

        return rate.ValidTo < rate.ValidFrom ? ("validTo", DomainErrors.Validation.ValidToBeforeValidFrom) : null;
    }

    private static Result<RateSchedule> Fail(string field, string error) =>
        Result<RateSchedule>.Failure(Result.Failure(error, [new(ApplicationErrors.FieldDetail, field)]));
}
