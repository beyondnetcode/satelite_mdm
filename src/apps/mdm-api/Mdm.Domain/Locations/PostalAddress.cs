namespace Mdm.Domain.Locations;

using Mdm.Domain.Geography;

/// <summary>
/// Dirección de cualquier país (ADR-MDM-002 D12): apunta a un lugar de Geografía y no copia sus nombres ni su código. Los dos textos
/// son solo para un país sin niveles cargados.
/// </summary>
public sealed record PostalAddress(string Line1, string CountryCode)
{
    public const int MaxLine = 200;
    public const int MaxAreaText = 100;
    public const int MaxPostalCode = 20;

    public Guid? GeoPlaceId { get; init; }

    public string? Line2 { get; init; }

    public string? LocalityText { get; init; }

    public string? AdministrativeAreaText { get; init; }

    public string? PostalCode { get; init; }

    public string? Reference { get; init; }
}

/// <summary>El lugar que nombra la dirección, si existe.</summary>
public sealed record AddressPlace(string CountryCode, bool IsActive, bool IsAddressLevel);

/// <summary>Qué permite y qué exige el país de la dirección, y a qué lugar apunta.</summary>
public sealed record AddressFacts
{
    /// <summary>El país declara niveles con uno de dirección: entonces el lugar es obligatorio.</summary>
    public bool HasLadder { get; init; }

    public AddressPlace? Place { get; init; }

    /// <summary>La petición trae un nombre o un código que no es el del lugar.</summary>
    public bool TextsContradictPlace { get; init; }

    /// <summary>Error de un texto que sin lugar no se puede guardar; nulo si no llegó ninguno.</summary>
    public string? UnplacedTextError { get; init; }

    public AddressFormat Format { get; init; } = AddressFormat.Generic;
}
