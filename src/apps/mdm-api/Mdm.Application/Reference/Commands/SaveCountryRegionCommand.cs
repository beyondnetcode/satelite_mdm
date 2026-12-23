namespace Mdm.Application.Reference.Commands;

using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Domain.Geography;

/// <summary>
/// CO-07: declara la configuración regional de un país (<c>ExpectedVersion</c> nulo, la primera vez) o la reemplaza entera
/// si la versión vigente es la esperada.
/// </summary>
public sealed record SaveCountryRegionCommand(string Alpha2, long? ExpectedVersion, RegionalSettingsInput Settings)
    : ICommand<SavedCountryRegion>;

/// <summary>Resultado: el país, la versión nueva y si se acaba de declarar.</summary>
public sealed record SavedCountryRegion(Guid CountryId, long Version, bool Declared);

internal sealed class SaveCountryRegionCommandValidator : AbstractValidator<SaveCountryRegionCommand>
{
    public SaveCountryRegionCommandValidator()
    {
        RuleFor(c => c.ExpectedVersion)
            .Must(v => v is null or > 0)
            .WithMessage(ApplicationErrors.Validation.ExpectedVersionInvalid);
    }
}
