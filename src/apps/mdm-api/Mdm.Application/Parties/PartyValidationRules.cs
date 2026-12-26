namespace Mdm.Application.Parties;

using Mdm.Application.Common;
using FluentValidation;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

/// <summary>Reglas de forma de Party (400). El mensaje es el código estable; los límites son los del contrato.</summary>
internal static class PartyValidationRules
{
    public const int CatalogCodeMaxLength = 50;

    public static IRuleBuilderOptions<T, string?> MustBeText<T>(this IRuleBuilder<T, string?> rule, TextLimit limit) => rule
        .Must(v => !string.IsNullOrWhiteSpace(v)).WithMessage(limit.Required)
        .Must(v => v is null || v.Trim().Length <= limit.Max).WithMessage(limit.TooLong);

    public static IRuleBuilderOptions<T, string?> MustFit<T>(this IRuleBuilder<T, string?> rule, int max, string error) => rule
        .Must(v => v is null || v.Trim().Length <= max).WithMessage(error);

    public static IRuleBuilderOptions<T, string?> MustBeCountry<T>(this IRuleBuilder<T, string?> rule) => rule
        .Must(IsCountry).WithMessage(PartyErrors.Validation.CountryCodeInvalid);

    public static bool IsCountry(string? value) => value is { Length: 2 } && value.All(char.IsAsciiLetterUpper);

    public static bool AreDigits(string? value, int length)
    {
        var text = DomainGuards.NormalizeOptionalText(value);
        return text is null || (text.Length == length && text.All(char.IsAsciiDigit));
    }

    /// <summary>Id de la Party, versión esperada y motivo: comunes a toda escritura con <c>If-Match</c>.</summary>
    public static void AddWriteRules<T>(this AbstractValidator<T> validator)
        where T : IPartyWriteCommand
    {
        validator.RuleFor(c => c.PartyId).MustBeId();
        validator.RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        validator.RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

/// <summary>Texto obligatorio con longitud máxima y sus dos códigos de error.</summary>
internal readonly record struct TextLimit(int Max, string Required, string TooLong);

internal sealed class IdentifierInputValidator : AbstractValidator<IdentifierInput>
{
    public IdentifierInputValidator()
    {
        RuleFor(i => i.CountryCode).MustBeCountry();
        RuleFor(i => i.SchemeCode).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength, PartyErrors.Validation.SchemeCodeRequired, PartyErrors.Validation.SchemeCodeTooLong));
        RuleFor(i => i.Value).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength, PartyErrors.Validation.IdentifierValueRequired, PartyErrors.Validation.IdentifierValueTooLong));
    }
}

internal sealed class RoleInputValidator : AbstractValidator<RoleInput>
{
    public RoleInputValidator(TimeProvider clock)
    {
        RuleFor(r => r.RoleTypeCode).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength, PartyErrors.Validation.RoleTypeCodeRequired, PartyErrors.Validation.RoleTypeCodeTooLong));
        RuleFor(r => r.ValidTo)
            .Must((role, to) => to is null || to >= (role.ValidFrom ?? BusinessClock.Today(clock)))
            .WithMessage(PartyErrors.Validation.ValidToBeforeValidFrom);
        RuleFor(r => r.CompanyPartyId).Must(id => id != Guid.Empty).WithMessage(DomainErrors.Validation.IdRequired);
    }
}

internal sealed class AddressInputValidator : AbstractValidator<AddressInput>
{
    public AddressInputValidator()
    {
        RuleFor(a => a.Line1).MustBeText(new TextLimit(200, AddressErrors.Validation.Line1Required, AddressErrors.Validation.Line1TooLong));
        RuleFor(a => a.CountryCode).MustBeCountry();
        RuleFor(a => a.Ubigeo).Must(v => PartyValidationRules.AreDigits(v, 6)).WithMessage(PartyErrors.Validation.UbigeoInvalid);
        RuleFor(a => a.GeoPlaceId).Must(id => id != Guid.Empty).WithMessage(AddressErrors.Validation.GeoPlaceIdInvalid);
        RuleFor(a => a.LocalityText).MustFit(100, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.AdministrativeAreaText).MustFit(100, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.Line2).MustFit(200, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.Reference).MustFit(200, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.Department).MustFit(100, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.Province).MustFit(100, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.District).MustFit(100, AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.PostalCode).MustFit(20, AddressErrors.Validation.TextTooLong);
    }
}

internal sealed class EstablishmentInputValidator : AbstractValidator<EstablishmentInput>
{
    public EstablishmentInputValidator()
    {
        RuleFor(e => e.KindCode).MustBeText(new TextLimit(
            PartyValidationRules.CatalogCodeMaxLength, PartyErrors.Validation.KindCodeRequired, PartyErrors.Validation.KindCodeTooLong));
        RuleFor(e => e.Name).MustBeText(new TextLimit(200, DomainErrors.Validation.NameRequired, DomainErrors.Validation.NameTooLong));
        RuleFor(e => e.TaxEstablishmentCode)
            .Must(v => PartyValidationRules.AreDigits(v, 4)).WithMessage(PartyErrors.Validation.TaxEstablishmentCodeInvalid);
        RuleFor(e => e.LocationId).Must(id => id != Guid.Empty).WithMessage(PartyErrors.Validation.LocationIdInvalid);
        RuleFor(e => e.Address).NotNull().When(e => e.LocationId is null).WithMessage(PartyErrors.Validation.AddressRequired);
        RuleFor(e => e.Address).Null().When(e => e.LocationId is not null).WithMessage(PartyErrors.Validation.AddressOrLocation);
        RuleFor(e => e.Address!).SetValidator(new AddressInputValidator()).When(e => e.Address is not null);
        RuleFor(e => e.Purposes)
            .Must(p => p is null || p.All(x => x is not null && PartyCodes.PurposeOf(x.PurposeCode) is not null))
            .WithMessage(PartyErrors.Validation.PurposeCodeInvalid);
        RuleFor(e => e.Purposes)
            .Must(p => p is null || p.Select(x => x?.PurposeCode).Distinct().Count() == p.Count)
            .WithMessage(PartyErrors.Validation.PurposesDuplicate);
    }
}
