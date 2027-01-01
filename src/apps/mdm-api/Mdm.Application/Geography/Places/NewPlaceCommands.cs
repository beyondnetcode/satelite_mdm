namespace Mdm.Application.Geography.Places;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography;
using Mdm.Domain.Geography.Names;
using Mdm.Domain.Geography.Places;
using Mdm.Domain.Geography.Successions;
using Mdm.Domain.Kernel;
using Mdm.Domain.Regional;

/// <summary>PL-03: una división con su código, o una localidad sin él. Sin idioma, el nombre es en español.</summary>
public sealed record RegisterPlaceCommand(string? Type, Guid? ParentId, string? OfficialName) : ICommand<GeographyWritten>
{
    public CodeRefDto? CanonicalCode { get; init; }

    public string? LanguageCode { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public string? SourceCode { get; init; }

    public string? SourceVersion { get; init; }
}

/// <summary>CO-02: un país con sus tres códigos ISO 3166-1. Nace sin divisiones.</summary>
public sealed record RegisterCountryCommand(string? Alpha2, string? Alpha3, string? Numeric) : ICommand<GeographyWritten>
{
    public string? OfficialName { get; init; }

    public string? EnglishName { get; init; }

    public DateOnly? ValidFrom { get; init; }

    public string? SourceCode { get; init; }

    public string? SourceVersion { get; init; }
}

internal sealed class RegisterPlaceCommandHandler(GeoPlaceWriter writer) : ICommandHandler<RegisterPlaceCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(RegisterPlaceCommand request, CancellationToken cancellationToken)
    {
        if (Check(request) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        var place = new NewPlace(request.OfficialName!.Trim(), request.LanguageCode ?? NewCountry.Language)
        {
            ValidFrom = request.ValidFrom,
            Source = PlaceForm.ReadSource(request.SourceCode, request.SourceVersion),
        };
        return await writer.RegisterAsync(
            [place.Source], (AuditActions.GeoPlaceRegistered, null), () => RegisterAsync(place, request, cancellationToken), cancellationToken).ConfigureAwait(false);
    }

    private async Task<Result<GeoPlace>> RegisterAsync(NewPlace place, RegisterPlaceCommand request, CancellationToken ct)
    {
        if (request.CanonicalCode is null)
        {
            var (container, siblings) = (await writer.Places.GetParentAsync(request.ParentId!.Value, ct).ConfigureAwait(false),
                await writer.Places.GetSiblingsAsync(request.ParentId!.Value, place.OfficialName, ct).ConfigureAwait(false));
            return GeoPlace.RegisterLocality(place, container, siblings);
        }

        // Una localidad no lleva código: lo dice el catálogo, no la forma.
        if (request.Type == PlaceType.Locality.Name)
        {
            return Result<GeoPlace>.Failure(PlaceErrors.SchemeNotApplicable);
        }

        var code = PlaceForm.ReadCode(request.CanonicalCode);
        var parent = await writer.Places.GetParentAsync(request.ParentId!.Value, ct).ConfigureAwait(false);
        var level = parent is null ? new LevelFacts(false) : await writer.Places.GetNextLevelAsync(parent, ct).ConfigureAwait(false);
        return GeoPlace.RegisterDivision(new NewDivision(place, code), parent, (level, await writer.Places.GetCodeFactsAsync(code, request.ParentId, ct).ConfigureAwait(false)));
    }

    private static string? Check(RegisterPlaceCommand place)
    {
        Func<string?>[] rules =
        [
            () => place.Type == PlaceType.AdministrativeDivision.Name || place.Type == PlaceType.Locality.Name ? null : PlaceErrors.PlaceTypeInvalid,
            () => place.ParentId is null ? PlaceErrors.ParentRequired : null,
            () => place.Type == PlaceType.AdministrativeDivision.Name && !PlaceForm.IsComplete(place.CanonicalCode) ? PlaceErrors.CanonicalCodeRequired : null,
            () => PlaceForm.CheckOfficialName(place.OfficialName),
            () => place.LanguageCode is null ? null : PlaceNames.CheckLanguage(place.LanguageCode),
            () => PlaceForm.CheckSource(place.SourceCode, place.SourceVersion),
        ];
        return PlaceForm.First(rules);
    }
}

internal sealed class RegisterCountryCommandHandler(GeoPlaceWriter writer) : ICommandHandler<RegisterCountryCommand, GeographyWritten>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<GeographyWritten>> Handle(RegisterCountryCommand request, CancellationToken cancellationToken)
    {
        if (Check(request) is { } error)
        {
            return GeographyWriter.Fail(error);
        }

        var place = new NewPlace(request.OfficialName!.Trim(), NewCountry.Language)
        {
            ValidFrom = request.ValidFrom,
            Source = PlaceForm.ReadSource(request.SourceCode, request.SourceVersion),
        };
        var country = new NewCountry(request.Alpha2!, request.Alpha3!, request.Numeric!, place) { EnglishName = GeographyWriter.Clean(request.EnglishName) };
        return await writer.RegisterAsync(
            [place.Source], (AuditActions.GeoCountryRegistered, null), () => RegisterAsync(country, cancellationToken), cancellationToken).ConfigureAwait(false);
    }

    private async Task<Result<GeoPlace>> RegisterAsync(NewCountry country, CancellationToken ct)
    {
        // El resto de MDM solo acepta países ISO 3166-1: uno inventado no serviría para nada más.
        if (CountryCode.Find(country.Alpha2) is null)
        {
            return Result<GeoPlace>.Failure(SuccessionErrors.CodeInvalidFormat);
        }

        foreach (var (scheme, value) in new[] { (CountryCodes.Alpha2, country.Alpha2), (CountryCodes.Alpha3, country.Alpha3), (CountryCodes.Numeric, country.Numeric) })
        {
            if (await writer.Places.IsCodeTakenAsync(scheme, value, ct).ConfigureAwait(false))
            {
                return Result<GeoPlace>.Failure(SuccessionErrors.CodeDuplicate);
            }
        }

        return Result<GeoPlace>.Success(GeoPlace.RegisterCountry(country));
    }

    private static string? Check(RegisterCountryCommand country)
    {
        Func<string?>[] rules =
        [
            () => IsAll(country.Alpha2, 2, char.IsAsciiLetterUpper) ? null : PlaceErrors.Alpha2Invalid,
            () => IsAll(country.Alpha3, 3, char.IsAsciiLetterUpper) ? null : PlaceErrors.Alpha3Invalid,
            () => IsAll(country.Numeric, 3, char.IsAsciiDigit) ? null : PlaceErrors.NumericInvalid,
            () => PlaceForm.CheckOfficialName(country.OfficialName),
            () => GeographyWriter.Clean(country.EnglishName) is { } english && PlaceForm.CheckOfficialName(english) is not null ? PlaceErrors.EnglishNameInvalid : null,
            () => PlaceForm.CheckSource(country.SourceCode, country.SourceVersion),
        ];
        return PlaceForm.First(rules);
    }

    private static bool IsAll(string? value, int length, Func<char, bool> isValid) => value?.Length == length && value.All(isValid);
}
