namespace Mdm.Application.Reference.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Regional;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>
/// Orden de las comprobaciones: quién actúa, que el código sea de un país (404), que la versión sea la esperada (412) y que los
/// valores sean válidos (400). Un dato de la plataforma: lo autoriza la presentación, solo al tenant interno (D-069).
/// </summary>
internal sealed class SaveCountrySettingsCommandHandler(ICountrySettingsRepository settingsByCountry, IUnitOfWork unitOfWork, RequestAudit audit)
    : ICommandHandler<SaveCountrySettingsCommand, SavedCountrySettings>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<SavedCountrySettings>> Handle(SaveCountrySettingsCommand request, CancellationToken cancellationToken)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var countryCode = CountryCode.Find(request.CountryCode);
        if (countryCode is null)
        {
            return Fail(DomainErrors.Regional.CountryUnknown);
        }

        var current = await settingsByCountry.GetAsync(countryCode, cancellationToken).ConfigureAwait(false);
        if (current?.Version != request.ExpectedVersion)
        {
            return Fail(ApplicationErrors.VersionMismatch);
        }

        var staged = await StageAsync(new Target(countryCode, current, actor.Value), request.Settings, cancellationToken).ConfigureAwait(false);
        if (staged.IsFailure)
        {
            return Fail(staged.Error);
        }

        var action = current is null ? AuditActions.CountrySettingsDeclared : AuditActions.CountrySettingsChanged;
        audit.Record(new AuditEntry(action, null, null, actor.Value.GetValue(), null) { CountryCode = countryCode.GetValue() });
        var saved = await unitOfWork.TrySaveAsync(cancellationToken).ConfigureAwait(false);
        return saved.IsFailure
            ? Fail(saved.Error)
            : Result<SavedCountrySettings>.Success(new SavedCountrySettings(countryCode.GetValue(), staged.Value, current is null));
    }

    /// <summary>Comprueba los valores y deja el cambio listo para guardar. Devuelve la versión nueva.</summary>
    private async Task<Result<long>> StageAsync(Target target, RegionalSettingsInput input, CancellationToken ct)
    {
        var settings = await CheckAsync(input, ct).ConfigureAwait(false);
        if (settings.IsFailure)
        {
            return Result<long>.Failure(settings.Error);
        }

        var saved = target.Current is null
            ? CountrySettings.Declare(target.CountryCode, settings.Value, target.Actor)
            : Change(target.Current, settings.Value, target.Actor);
        if (saved.IsFailure)
        {
            return Result<long>.Failure(saved.Error);
        }

        await (target.Current is null ? settingsByCountry.AddAsync(saved.Value, ct) : settingsByCountry.UpdateAsync(saved.Value, ct)).ConfigureAwait(false);
        return Result<long>.Success(saved.Value.Version);
    }

    private async Task<Result<RegionalSettings>> CheckAsync(RegionalSettingsInput input, CancellationToken ct)
    {
        var settings = RegionalSettings.Create(input);
        if (settings.IsFailure)
        {
            return settings;
        }

        return await settingsByCountry.CurrenciesExistAsync(settings.Value.CurrencyCodes, ct).ConfigureAwait(false)
            ? settings
            : Result<RegionalSettings>.Failure(DomainErrors.Validation.UnknownCurrency);
    }

    private static Result<CountrySettings> Change(CountrySettings current, RegionalSettings settings, ActorId actor)
    {
        var changed = current.Change(settings, actor);
        return changed.IsSuccess ? Result<CountrySettings>.Success(current) : Result<CountrySettings>.Failure(changed.Error);
    }

    private static Result<SavedCountrySettings> Fail(string error) => Result<SavedCountrySettings>.Failure(error);

    /// <summary>Qué país se cambia, qué configuración tenía y quién la cambia.</summary>
    private sealed record Target(CountryCode CountryCode, CountrySettings? Current, ActorId Actor);
}
