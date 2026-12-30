namespace Mdm.Application.Geography.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Reference.Abstractions;
using Mdm.Domain.Geography;
using Mdm.Domain.Kernel;

/// <summary>CO-05.</summary>
public sealed record GetTerritorialSchemaQuery(string CountryCode) : IQuery<TerritorialSchemaDto>;

/// <summary>PL-04, y PL-06 y CD-01 con <c>Full</c>. Sin fecha, hoy.</summary>
public sealed record GetPlaceQuery(Guid Id, DateOnly? AsOf = null, bool Full = false) : IQuery<PlaceDto>;

/// <summary>PL-02. Sin esquema, busca el código en todos.</summary>
public sealed record ResolvePlaceQuery(string? Value, string? SchemeCode, DateOnly? AsOf = null, bool Full = false) : IQuery<PlaceResolutionDto>;

internal sealed class GetTerritorialSchemaQueryHandler(IPlaceReadStore store, IReferenceReadStore countries, TimeProvider clock) : IQueryHandler<GetTerritorialSchemaQuery, TerritorialSchemaDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<TerritorialSchemaDto>> Handle(GetTerritorialSchemaQuery request, CancellationToken cancellationToken)
    {
        var schema = await store.GetTerritorialSchemaAsync(request.CountryCode, cancellationToken).ConfigureAwait(false);
        if (schema is not null)
        {
            return Result<TerritorialSchemaDto>.Success(schema);
        }

        var country = await countries.GetCountryAsync(request.CountryCode, BusinessClock.Today(clock), cancellationToken).ConfigureAwait(false);
        return Result<TerritorialSchemaDto>.Failure(
            country is null ? DomainErrors.Geography.CountryNotFound : DomainErrors.Geography.SchemaNotDeclared);
    }
}

internal sealed class GetPlaceQueryHandler(IPlaceReadStore store, TimeProvider clock) : IQueryHandler<GetPlaceQuery, PlaceDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PlaceDto>> Handle(GetPlaceQuery request, CancellationToken cancellationToken)
    {
        var place = await store.GetAsync(new PlaceLookup(request.Id, request.AsOf ?? BusinessClock.Today(clock), request.Full), cancellationToken).ConfigureAwait(false);
        return place is null ? Result<PlaceDto>.Failure(DomainErrors.Geography.PlaceNotFound) : Result<PlaceDto>.Success(place);
    }
}

internal sealed class ResolvePlaceQueryHandler(IPlaceReadStore store, TimeProvider clock) : IQueryHandler<ResolvePlaceQuery, PlaceResolutionDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PlaceResolutionDto>> Handle(ResolvePlaceQuery request, CancellationToken cancellationToken)
    {
        if (PlaceCodes.Check(request.Value) is { } error)
        {
            return Result<PlaceResolutionDto>.Failure(error);
        }

        var day = request.AsOf ?? BusinessClock.Today(clock);
        var value = GeographyText.NormalizeCode(request.Value!);
        var matches = await store.FindByCodeAsync(new CodeLookup(value, request.SchemeCode, day), cancellationToken).ConfigureAwait(false);

        // «15» es Lima en el UBIGEO y Arica y Parinacota en el código chileno: sin esquema no se adivina.
        if (matches.Select(m => m.PlaceId).Distinct().Count() > 1)
        {
            return Result<PlaceResolutionDto>.Success(PlaceResolutionDto.Ambiguous([.. matches.Select(m => m.Code.SchemeCode).Distinct().Order(StringComparer.Ordinal)]));
        }

        var match = matches.Count == 0 ? null : matches[0];
        var place = match is null ? null : await store.GetAsync(new PlaceLookup(match.PlaceId, day, request.Full), cancellationToken).ConfigureAwait(false);
        return place is null
            ? Result<PlaceResolutionDto>.Failure(DomainErrors.Geography.PlaceNotFound)
            : Result<PlaceResolutionDto>.Success(new PlaceResolutionDto(place, match!.Code));
    }
}
