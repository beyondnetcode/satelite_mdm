using Mdm.Application.Locations.Abstractions;
using Mdm.Application.Locations.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Locations;

namespace Mdm.Infrastructure.Geocoding;

/// <summary>Sin proveedor configurado: no se llama a nadie.</summary>
internal sealed class DisabledGeocoder : IGeocoder
{
    public string? SourceCode => null;

    public Task<Result<IReadOnlyList<PointProposalDto>>> ProposeAsync(GeocodeRequest request, CancellationToken ct) =>
        Task.FromResult(Result<IReadOnlyList<PointProposalDto>>.Failure(GeocodingErrors.NotConfigured));
}
