using Mdm.Domain.Locations;

namespace Mdm.Domain.Parties;

/// <summary>Tipo, nombre y código tributario; una ubicación o una dirección propia, nunca ambas; y ningún propósito repetido.</summary>
internal sealed class EstablishmentDataValidator(ValueObject<EstablishmentData> subject) : AbstractRuleValidator<ValueObject<EstablishmentData>>(subject)
{
    private static readonly TextRule KindCodeRule = new(
        "KindCode", TextRule.CatalogCodeMaxLength, PartyErrors.Validation.KindCodeRequired, PartyErrors.Validation.KindCodeTooLong);

    private static readonly TextRule NameRule = new(
        "Name", Name.MaxLength, DomainErrors.Validation.NameRequired, DomainErrors.Validation.NameTooLong);

    private const int TaxCodeLength = 4;

    public override void AddRules(RuleContext? context)
    {
        var data = Subject.GetValue();
        Check(nameof(EstablishmentData.KindCode), KindCodeRule.Check(data.KindCode));
        Check(nameof(EstablishmentData.Name), NameRule.Check(data.Name));
        Check(
            nameof(EstablishmentData.TaxEstablishmentCode),
            data.TaxEstablishmentCode is null || IsTaxCode(data.TaxEstablishmentCode) ? null : PartyErrors.Validation.TaxEstablishmentCodeInvalid);
        Check(nameof(EstablishmentData.LocationId), data.LocationId == Guid.Empty ? PartyErrors.Validation.LocationIdInvalid : null);
        Check(nameof(EstablishmentData.Address), data.LocationId is null == data.Address is null ? PartyErrors.Validation.AddressOrLocation : null);
        Check(nameof(EstablishmentData.Address), data.Address is { } address ? AddressDetails.Create(address).FirstErrorCode() : null);
        Check(
            nameof(EstablishmentData.Purposes),
            data.Purposes is { } purposes && purposes.DistinctBy(p => p.Purpose.Id).Count() != purposes.Count ? PartyErrors.Validation.PurposesDuplicate : null);
    }

    private static bool IsTaxCode(string value) => value.Length == TaxCodeLength && value.All(char.IsAsciiDigit);

    private void Check(string property, string? error)
    {
        if (error is not null)
        {
            AddBrokenRule(property, error);
        }
    }
}
