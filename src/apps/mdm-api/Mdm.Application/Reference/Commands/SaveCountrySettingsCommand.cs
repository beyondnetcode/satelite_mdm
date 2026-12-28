namespace Mdm.Application.Reference.Commands;

using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Domain.Regional;

/// <summary>
/// RS-03: declara la configuración regional de un país (<c>ExpectedVersion</c> nulo, la primera vez) o la reemplaza entera
/// si la versión vigente es la esperada.
/// </summary>
public sealed record SaveCountrySettingsCommand(string CountryCode, long? ExpectedVersion, RegionalSettingsInput Settings)
    : ICommand<SavedCountrySettings>;

/// <summary>Resultado: el país, la versión nueva y si se acaba de declarar.</summary>
public sealed record SavedCountrySettings(string CountryCode, long Version, bool Declared);

internal sealed class SaveCountrySettingsCommandValidator : AbstractValidator<SaveCountrySettingsCommand>
{
    public SaveCountrySettingsCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion)
            .Must(v => v is null or > 0)
            .WithMessage(ApplicationErrors.Validation.ExpectedVersionInvalid);
    }
}
