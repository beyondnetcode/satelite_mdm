namespace Mdm.Application.Parties.Commands;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.ValueObjects;
using Mdm.Domain.Parties;

/// <summary>Un lugar de llenado por su ruta: en qué sede está y cuál es. Con otra sede no existe.</summary>
public sealed record FillingSiteRef(Guid EstablishmentId, Guid SiteId);

/// <summary>Punto recibido: los dos ejes, o ninguno.</summary>
public sealed record FillingPointInput(decimal? Latitude, decimal? Longitude, int? GeofenceRadiusMeters = null);

/// <summary>Lo editable de un lugar. Sin <c>ValidFrom</c>, desde hoy.</summary>
public sealed record FillingSiteInput(string? KindCode, string? Name)
{
    public DateOnly? ValidFrom { get; init; }

    public DateOnly? ValidTo { get; init; }

    public FillingPointInput? Location { get; init; }

    public Guid? LocationId { get; init; }

    /// <summary>La petición no nombra la ubicación registrada: no cambia.</summary>
    public bool OmitsLocationId { get; init; }

    public string? AccessReference { get; init; }

    public int? MaxSimultaneousContainers { get; init; }

    public bool AcceptsReefer { get; init; }

    public bool AcceptsDangerousGoods { get; init; }

    public IReadOnlyList<string?>? AcceptedDangerousGoodsCodes { get; init; }

    public string? ScheduleNotes { get; init; }

    public string? Observations { get; init; }

    internal FillingSiteData ToData(DateOnly today) => new((KindCode ?? string.Empty).Trim(), (Name ?? string.Empty).Trim(), new Validity(ValidFrom ?? today, ValidTo))
    {
        Point = Location is { } point ? new FillingPoint(point.Latitude, point.Longitude, point.GeofenceRadiusMeters) : null,
        LocationId = LocationId,
        AccessReference = DomainGuards.NormalizeOptionalText(AccessReference),
        MaxSimultaneousContainers = MaxSimultaneousContainers,
        AcceptsReefer = AcceptsReefer,
        AcceptsDangerousGoods = AcceptsDangerousGoods,
        ScheduleNotes = DomainGuards.NormalizeOptionalText(ScheduleNotes),
        Observations = DomainGuards.NormalizeOptionalText(Observations),
    };

    internal IReadOnlyList<string> DangerousGoodsCodes => [.. (AcceptedDangerousGoodsCodes ?? []).OfType<string>()];
}

/// <summary>Lo editable de una zona.</summary>
public sealed record FillingZoneInput(string? Name, int? MaxSimultaneousContainers = null, string? Observations = null)
{
    internal FillingZoneData ToData() => new((Name ?? string.Empty).Trim())
    {
        MaxSimultaneousContainers = MaxSimultaneousContainers,
        Observations = DomainGuards.NormalizeOptionalText(Observations),
    };
}

/// <summary>F-03.</summary>
public sealed record OpenFillingSiteCommand(Guid PartyId, long ExpectedVersion, Guid EstablishmentId, FillingSiteInput Data) : IPartyWriteCommand
{
    public string? Code { get; init; }
}

/// <summary>F-04.</summary>
public sealed record ChangeFillingSiteCommand(Guid PartyId, long ExpectedVersion, FillingSiteRef Site, FillingSiteInput Data) : IPartyWriteCommand;

/// <summary>F-05 a F-07: desactiva, reactiva o cierra un lugar.</summary>
public sealed record ChangeFillingSiteStatusCommand(Guid PartyId, long ExpectedVersion, FillingSiteRef Site, EstablishmentTransition Transition) : IPartyWriteCommand
{
    public string? Reason { get; init; }
}

/// <summary>F-08.</summary>
public sealed record AddFillingZoneCommand(Guid PartyId, long ExpectedVersion, FillingSiteRef Site, FillingZoneInput Data) : IPartyWriteCommand
{
    public string? Code { get; init; }
}

/// <summary>F-09.</summary>
public sealed record ChangeFillingZoneCommand(Guid PartyId, long ExpectedVersion, FillingSiteRef Site, FillingZoneInput Data) : IPartyWriteCommand
{
    public required Guid ZoneId { get; init; }
}

/// <summary>F-10 y F-11: desactiva o reactiva una zona.</summary>
public sealed record SetFillingZoneActiveCommand(Guid PartyId, long ExpectedVersion, FillingSiteRef Site, Guid ZoneId) : IPartyWriteCommand
{
    public required bool Active { get; init; }
}

internal sealed class OpenFillingSiteCommandValidator : AbstractValidator<OpenFillingSiteCommand>
{
    public OpenFillingSiteCommandValidator(BusinessClock clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.EstablishmentId).MustBeId();
        RuleFor(c => c.Code!).MustBeCode();
        RuleFor(c => c.Data).MustHold(d => FillingSites.CheckForm(d, clock.Today));
    }
}

internal sealed class ChangeFillingSiteCommandValidator : AbstractValidator<ChangeFillingSiteCommand>
{
    public ChangeFillingSiteCommandValidator(BusinessClock clock)
    {
        this.AddWriteRules();
        RuleFor(c => c.Site.SiteId).MustBeId();
        RuleFor(c => c.Data).MustHold(d => FillingSites.CheckForm(d, clock.Today));
    }
}

internal sealed class ChangeFillingSiteStatusCommandValidator : AbstractValidator<ChangeFillingSiteStatusCommand>
{
    public ChangeFillingSiteStatusCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Site.SiteId).MustBeId();
    }
}

internal sealed class AddFillingZoneCommandValidator : AbstractValidator<AddFillingZoneCommand>
{
    public AddFillingZoneCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.Site.SiteId).MustBeId();
        RuleFor(c => c.Code).MustHold(code => FillingZoneCode.Create(code).FirstErrorCode());
        RuleFor(c => c.Data).MustHold(d => FillingZoneDetails.Create(d.ToData()).FirstErrorCode());
    }
}

internal sealed class ChangeFillingZoneCommandValidator : AbstractValidator<ChangeFillingZoneCommand>
{
    public ChangeFillingZoneCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.ZoneId).MustBeId();
        RuleFor(c => c.Data).MustHold(d => FillingZoneDetails.Create(d.ToData()).FirstErrorCode());
    }
}

internal sealed class SetFillingZoneActiveCommandValidator : AbstractValidator<SetFillingZoneActiveCommand>
{
    public SetFillingZoneActiveCommandValidator()
    {
        this.AddWriteRules();
        RuleFor(c => c.ZoneId).MustBeId();
    }
}

internal sealed class OpenFillingSiteCommandHandler(PartyWriter writer) : ICommandHandler<OpenFillingSiteCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(OpenFillingSiteCommand request, CancellationToken cancellationToken)
    {
        var site = new NewFillingSite(request.EstablishmentId, Code.Create(request.Code), request.Data.ToData(writer.Today)) { DangerousGoodsCodes = request.Data.DangerousGoodsCodes };
        return writer.WriteAsync(
            new PartyWrite(request.PartyId, request.ExpectedVersion, AuditActions.FillingSiteOpened)
            {
                LocationId = request.Data.LocationId,
                Locate = (party, _) => party.FindEstablishment(request.EstablishmentId) is null ? PartyErrors.NotFound : null,
            },
            (party, operation) => party.OpenFillingSite(site, operation),
            cancellationToken);
    }
}

internal sealed class ChangeFillingSiteCommandHandler(PartyWriter writer) : ICommandHandler<ChangeFillingSiteCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ChangeFillingSiteCommand request, CancellationToken cancellationToken)
    {
        var change = new FillingSiteChange(request.Data.ToData(writer.Today)) { KeepsLocation = request.Data.OmitsLocationId, DangerousGoodsCodes = request.Data.DangerousGoodsCodes };
        return writer.WriteAsync(
            FillingSites.WriteOf(request, request.Site, AuditActions.FillingSiteChanged) with { LocationId = request.Data.LocationId },
            (party, operation) => party.ChangeFillingSite(request.Site.SiteId, change, operation),
            cancellationToken);
    }
}

internal sealed class ChangeFillingSiteStatusCommandHandler(PartyWriter writer) : ICommandHandler<ChangeFillingSiteStatusCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ChangeFillingSiteStatusCommand request, CancellationToken cancellationToken)
    {
        var id = request.Site.SiteId;
        (string Action, Func<Party, PartyOperation, Result> Change) step = request.Transition switch
        {
            EstablishmentTransition.Deactivate => (AuditActions.FillingSiteDeactivated, (party, operation) => party.DeactivateFillingSite(id, operation)),
            EstablishmentTransition.Reactivate => (AuditActions.FillingSiteReactivated, (party, operation) => party.ReactivateFillingSite(id, operation)),
            _ => (AuditActions.FillingSiteClosed, (party, operation) => party.CloseFillingSite(id, operation)),
        };
        return writer.WriteAsync(FillingSites.WriteOf(request, request.Site, step.Action), step.Change, cancellationToken);
    }
}

internal sealed class AddFillingZoneCommandHandler(PartyWriter writer) : ICommandHandler<AddFillingZoneCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(AddFillingZoneCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            FillingSites.WriteOf(request, request.Site, AuditActions.FillingZoneAdded),
            (party, operation) => party.AddFillingZone(request.Site.SiteId, (FillingZoneCode.Create(request.Code), request.Data.ToData()), operation),
            cancellationToken);
}

internal sealed class ChangeFillingZoneCommandHandler(PartyWriter writer) : ICommandHandler<ChangeFillingZoneCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(ChangeFillingZoneCommand request, CancellationToken cancellationToken) =>
        writer.WriteAsync(
            FillingSites.ZoneWriteOf(request, (request.Site, request.ZoneId), AuditActions.FillingZoneChanged),
            (party, operation) => party.ChangeFillingZone((request.Site.SiteId, request.ZoneId), request.Data.ToData(), operation),
            cancellationToken);
}

internal sealed class SetFillingZoneActiveCommandHandler(PartyWriter writer) : ICommandHandler<SetFillingZoneActiveCommand, PartyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public Task<Result<PartyWritten>> Handle(SetFillingZoneActiveCommand request, CancellationToken cancellationToken)
    {
        var target = (request.Site.SiteId, request.ZoneId);
        return writer.WriteAsync(
            FillingSites.ZoneWriteOf(request, (request.Site, request.ZoneId), request.Active ? AuditActions.FillingZoneReactivated : AuditActions.FillingZoneDeactivated),
            (party, operation) => request.Active ? party.ReactivateFillingZone(target, operation) : party.DeactivateFillingZone(target, operation),
            cancellationToken);
    }
}

internal static class FillingSites
{
    private const int MaxDangerousGoodsCodes = 100;

    /// <summary>La forma del lugar y la de los IMO que pide, que no se guardan.</summary>
    public static string? CheckForm(FillingSiteInput data, DateOnly today) =>
        FillingSiteDetails.Create(data.ToData(today)).FirstErrorCode()
        ?? (data.AcceptedDangerousGoodsCodes is { } codes && (codes.Count > MaxDangerousGoodsCodes || codes.Any(string.IsNullOrWhiteSpace))
            ? PartyFillingSiteErrors.Validation.DangerousGoodsCodesInvalid
            : null);

    /// <summary>Escritura sobre un lugar: existe si está en la sede de la ruta.</summary>
    public static PartyWrite WriteOf(IPartyWriteCommand command, FillingSiteRef site, string action) =>
        new(command.PartyId, command.ExpectedVersion, action)
        {
            PartId = site.SiteId,
            Reason = command.Reason,
            Locate = (party, _) => Find(party, site) is null ? PartyErrors.NotFound : null,
        };

    public static PartyWrite ZoneWriteOf(IPartyWriteCommand command, (FillingSiteRef Site, Guid ZoneId) target, string action) =>
        WriteOf(command, target.Site, action) with
        {
            PartId = target.ZoneId,
            Locate = (party, _) => Find(party, target.Site)?.FindZone(target.ZoneId) is null ? PartyErrors.NotFound : null,
        };

    private static FillingSite? Find(Party party, FillingSiteRef site) =>
        party.FindFillingSite(site.SiteId) is { } found && found.EstablishmentId == site.EstablishmentId ? found : null;
}
