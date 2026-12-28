namespace Mdm.Application.Locations.Abstractions;

using Mdm.Application.Locations.DTOs;
using Mdm.Domain.Kernel;

/// <summary>Lo único que sale hacia el proveedor: el país y la dirección en una línea (ADR-MDM-004 D6).</summary>
public sealed record GeocodeRequest(string CountryCode, string Text);

/// <summary>
/// Propone puntos para una dirección (ADR-MDM-004). Un fallo del proveedor es <c>geocoding.unavailable</c>, no una excepción: sin él, el
/// punto se escribe a mano.
/// </summary>
public interface IGeocoder
{
    /// <summary>Código de su fuente en <c>SourceLicenses</c>; nulo si no hay proveedor configurado.</summary>
    string? SourceCode { get; }

    /// <summary>De más a menos parecida. Vacía si no encontró nada.</summary>
    Task<Result<IReadOnlyList<PointProposalDto>>> ProposeAsync(GeocodeRequest request, CancellationToken ct);
}
