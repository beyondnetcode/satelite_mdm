namespace Mdm.Application.Parties;

using Mdm.Application.Common;
using FluentValidation;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;
using Mdm.Domain.Parties;

internal static class PartyValidationRules
{
    /// <summary>Id de la Party, versión esperada y motivo: comunes a toda escritura con <c>If-Match</c>.</summary>
    public static void AddWriteRules<T>(this AbstractValidator<T> validator)
        where T : IPartyWriteCommand
    {
        validator.RuleFor(c => c.PartyId).MustBeId();
        validator.RuleFor(c => c.ExpectedVersion).MustBeExpectedVersion();
        validator.RuleFor(c => c.Reason).MustBeOptionalReason();
    }
}

internal sealed class IdentifierInputValidator : AbstractValidator<IdentifierInput>
{
    public IdentifierInputValidator() => RuleFor(i => i).MustHold(i => PartyIdentifierCode.Create(i.ToKey()).FirstErrorCode());
}

internal sealed class RoleInputValidator : AbstractValidator<RoleInput>
{
    public RoleInputValidator(TimeProvider clock) =>
        RuleFor(r => r).MustHold(r => RoleAssignment.Create(r.ToRole(BusinessClock.Today(clock))).FirstErrorCode());
}

/// <summary>
/// Los nombres del territorio, que con lugar solo se contrastan y no llegan a la dirección: el dominio no los ve. El resto lo comprueba él.
/// </summary>
internal sealed class AddressInputValidator : AbstractValidator<AddressInput>
{
    private const int UbigeoLength = 6;

    public AddressInputValidator()
    {
        RuleFor(a => a.Ubigeo).Must(IsUbigeo).WithMessage(PartyErrors.Validation.UbigeoInvalid);
        RuleFor(a => a.LocalityText).Must(IsAreaText).WithMessage(AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.AdministrativeAreaText).Must(IsAreaText).WithMessage(AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.Department).Must(IsAreaText).WithMessage(AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.Province).Must(IsAreaText).WithMessage(AddressErrors.Validation.TextTooLong);
        RuleFor(a => a.District).Must(IsAreaText).WithMessage(AddressErrors.Validation.TextTooLong);
    }

    private static bool IsUbigeo(string? value) =>
        DomainGuards.NormalizeOptionalText(value) is not { } text || (text.Length == UbigeoLength && text.All(char.IsAsciiDigit));

    private static bool IsAreaText(string? value) => value is null || value.Trim().Length <= PostalAddress.MaxAreaText;
}

internal sealed class EstablishmentInputValidator : AbstractValidator<EstablishmentInput>
{
    public EstablishmentInputValidator()
    {
        // Sin propósitos legibles no hay datos que preguntarle al dominio.
        ClassLevelCascadeMode = CascadeMode.Stop;
        RuleFor(e => e.Purposes)
            .Must(p => p is null || p.All(x => x is not null && PartyCodes.PurposeOf(x.PurposeCode) is not null))
            .WithMessage(PartyErrors.Validation.PurposeCodeInvalid);
        RuleFor(e => e.Address).NotNull().When(e => e.LocationId is null).WithMessage(PartyErrors.Validation.AddressRequired);
        RuleFor(e => e).MustHold(e => EstablishmentDetails.Create(e.ToData()).FirstErrorCode());
        RuleFor(e => e.Address!).SetValidator(new AddressInputValidator()).When(e => e.Address is not null);
    }
}
