using Mdm.Domain.Parties;

namespace Mdm.Domain.Kernel.Validators;

/// <summary>Forma de un código de país: dos letras mayúsculas. Que MDM lo tenga lo dice el maestro de Geografía.</summary>
internal static class CountryForm
{
    public static string? Check(string? value) =>
        value is { Length: 2 } && value.All(char.IsAsciiLetterUpper) ? null : PartyErrors.Validation.CountryCodeInvalid;
}
