namespace Mdm.Application.Geography.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Application.Reference.Abstractions;
using Mdm.Domain.Kernel;

/// <summary>CO-08: cómo se escribe una dirección del país y qué se exige.</summary>
public sealed record GetAddressFormatQuery(string CountryCode) : IQuery<AddressFormatDto>;

internal sealed class GetAddressFormatQueryHandler(IAddressReadStore store, IReferenceReadStore countries, TimeProvider clock)
    : IQueryHandler<GetAddressFormatQuery, AddressFormatDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<AddressFormatDto>> Handle(GetAddressFormatQuery request, CancellationToken cancellationToken)
    {
        if (await store.GetFormatAsync(request.CountryCode, cancellationToken).ConfigureAwait(false) is { } declared)
        {
            return Result<AddressFormatDto>.Success(declared);
        }

        var country = await countries.GetCountryAsync(request.CountryCode, BusinessClock.Today(clock), cancellationToken).ConfigureAwait(false);
        return country is null
            ? Result<AddressFormatDto>.Failure(DomainErrors.Geography.CountryNotFound)
            : Result<AddressFormatDto>.Success(AddressFormatDto.GenericFor(request.CountryCode));
    }
}
