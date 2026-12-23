namespace Mdm.Application.Reference.Commands;

using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Organization;
using Mdm.Application.Organization.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;

/// <summary>
/// Orden de las comprobaciones: quién actúa, que el país exista (404), que la versión sea la esperada (412) y que los
/// valores sean válidos (400). Un dato de la plataforma: lo autoriza la presentación, solo al tenant interno (D-069).
/// </summary>
internal sealed class SaveCountryRegionCommandHandler(ICountryRegionRepository regions, IUnitOfWork unitOfWork, RequestAudit audit)
    : ICommandHandler<SaveCountryRegionCommand, SavedCountryRegion>
{
    public async Task<Result<SavedCountryRegion>> Handle(SaveCountryRegionCommand request, CancellationToken cancellationToken)
    {
        var actor = audit.Actor();
        if (actor.IsFailure)
        {
            return Fail(actor.Error);
        }

        var countryId = await regions.FindCountryAsync(request.Alpha2, cancellationToken).ConfigureAwait(false);
        if (countryId is null)
        {
            return Fail(DomainErrors.Geography.CountryNotFound);
        }

        var current = await regions.GetAsync(countryId, cancellationToken).ConfigureAwait(false);
        if (current?.Version != request.ExpectedVersion)
        {
            return Fail(ApplicationErrors.VersionMismatch);
        }

        var staged = await StageAsync(new Target(countryId, current, actor.Value), request.Settings, cancellationToken).ConfigureAwait(false);
        if (staged.IsFailure)
        {
            return Fail(staged.Error);
        }

        var action = current is null ? AuditActions.CountryRegionDeclared : AuditActions.CountryRegionChanged;
        audit.Record(new AuditEntry(action, null, null, actor.Value.GetValue(), null) { CountryId = countryId.GetValue() });
        var saved = await unitOfWork.TrySaveAsync(cancellationToken).ConfigureAwait(false);
        return saved.IsFailure
            ? Fail(saved.Error)
            : Result<SavedCountryRegion>.Success(new SavedCountryRegion(countryId.GetValue(), staged.Value, current is null));
    }

    /// <summary>Comprueba los valores y deja el cambio listo para guardar. Devuelve la versión nueva.</summary>
    private async Task<Result<long>> StageAsync(Target target, RegionalSettingsInput input, CancellationToken ct)
    {
        var settings = await CheckAsync(input, ct).ConfigureAwait(false);
        if (settings.IsFailure)
        {
            return Result<long>.Failure(settings.Error);
        }

        var region = target.Current is null
            ? CountryRegion.Declare(target.CountryId, settings.Value, target.Actor)
            : Change(target.Current, settings.Value, target.Actor);
        if (region.IsFailure)
        {
            return Result<long>.Failure(region.Error);
        }

        await (target.Current is null ? regions.AddAsync(region.Value, ct) : regions.UpdateAsync(region.Value, ct)).ConfigureAwait(false);
        return Result<long>.Success(region.Value.Version);
    }

    private async Task<Result<RegionalSettings>> CheckAsync(RegionalSettingsInput input, CancellationToken ct)
    {
        var settings = RegionalSettings.Create(input);
        if (settings.IsFailure)
        {
            return settings;
        }

        return await regions.CurrenciesExistAsync(settings.Value.CurrencyCodes, ct).ConfigureAwait(false)
            ? settings
            : Result<RegionalSettings>.Failure(DomainErrors.Validation.UnknownCurrency);
    }

    private static Result<CountryRegion> Change(CountryRegion region, RegionalSettings settings, ActorId actor)
    {
        var changed = region.Change(settings, actor);
        return changed.IsSuccess ? Result<CountryRegion>.Success(region) : Result<CountryRegion>.Failure(changed.Error);
    }

    private static Result<SavedCountryRegion> Fail(string error) => Result<SavedCountryRegion>.Failure(error);

    /// <summary>Qué país se cambia, qué configuración tenía y quién la cambia.</summary>
    private sealed record Target(CountryId CountryId, CountryRegion? Current, ActorId Actor);
}
