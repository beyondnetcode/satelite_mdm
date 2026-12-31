namespace Mdm.Application.Locations.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.DTOs;
using Mdm.Application.Parties;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;

/// <summary>LO-12: propone puntos para una dirección. No guarda nada.</summary>
public sealed record ProposePointsQuery(string? CountryCode, Guid? GeoPlaceId, LocationAddressInput Address) : IQuery<PointProposalsDto>
{
    internal PostalAddress ToAddress()
    {
        var lines = Address.ToLines();
        return new PostalAddress(lines.Line1, CountryCode ?? string.Empty)
        {
            GeoPlaceId = GeoPlaceId,
            Line2 = lines.Line2,
            LocalityText = lines.LocalityText,
            AdministrativeAreaText = lines.AdministrativeAreaText,
            PostalCode = lines.PostalCode,
            Reference = lines.Reference,
        };
    }
}

internal sealed class ProposePointsQueryValidator : AbstractValidator<ProposePointsQuery>
{
    public ProposePointsQueryValidator() => RuleFor(q => q).MustHold(q => AddressDetails.Create(q.ToAddress()).FirstErrorCode());
}

#pragma warning disable S107 // Dependencias inyectadas: proveedor, licencia, territorio y reloj.
internal sealed class ProposePointsQueryHandler(IGeocoder geocoder, ILocationReadStore store, IAddressReadStore addresses, TimeProvider clock)
#pragma warning restore S107
    : IQueryHandler<ProposePointsQuery, PointProposalsDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PointProposalsDto>> Handle(ProposePointsQuery request, CancellationToken cancellationToken)
    {
        // La licencia se mira antes de preguntar: lo que no se puede conservar ni se pide ni se paga (D4).
        var license = geocoder.SourceCode is { } source ? await store.FindStorableLicenseAsync(source, cancellationToken).ConfigureAwait(false) : null;
        if (license is null)
        {
            return Result<PointProposalsDto>.Failure(GeocodingErrors.NotConfigured);
        }

        var country = request.CountryCode!;
        var geography = await addresses.DescribeAsync(new AddressLookup(country, request.GeoPlaceId, BusinessClock.Today(clock)), cancellationToken).ConfigureAwait(false);
        if (CheckPlace(request, geography) is { } error)
        {
            return Result<PointProposalsDto>.Failure(error);
        }

        var found = await geocoder.ProposeAsync(new GeocodeRequest(country, TextOf(request, geography)), cancellationToken).ConfigureAwait(false);
        return found.IsFailure
            ? Result<PointProposalsDto>.Failure(found.Error)
            : Result<PointProposalsDto>.Success(new PointProposalsDto(found.Value, license));
    }

    private static string? CheckPlace(ProposePointsQuery request, AddressGeography geography)
    {
        if (request.GeoPlaceId is null)
        {
            return null;
        }

        if (geography.Place is not { } place)
        {
            return AddressErrors.PlaceNotFound;
        }

        return place.CountryCode == request.CountryCode ? null : AddressErrors.PlaceCountryMismatch;
    }

    /// <summary>La segunda línea y la referencia no salen: no ayudan a situar la puerta y pueden nombrar a alguien (D6).</summary>
    private static string TextOf(ProposePointsQuery request, AddressGeography geography)
    {
        var address = request.ToAddress() with { Line2 = null, Reference = null };
        return string.Join(", ", AddressWriting.LinesOf(address, geography.Place, geography.Format));
    }
}
