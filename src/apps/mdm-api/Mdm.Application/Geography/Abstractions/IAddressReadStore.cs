namespace Mdm.Application.Geography.Abstractions;

using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography;

/// <summary>Puerto de lectura de lo que Geografía sabe de las direcciones de un país: su formato, sus niveles y sus lugares.</summary>
public interface IAddressReadStore
{
    /// <summary>El formato declarado de un país; nulo si no declaró ninguno.</summary>
    Task<AddressFormatDto?> GetFormatAsync(string countryCode, CancellationToken ct);

    Task<AddressGeography> DescribeAsync(AddressLookup lookup, CancellationToken ct);
}

/// <summary>País y, si lo tiene, lugar de una dirección.</summary>
public sealed record AddressLookup(string CountryCode, Guid? PlaceId, DateOnly Day);

/// <summary>Lo que Geografía dice de una dirección. <c>Place</c> es nulo si no se pidió o no existe.</summary>
public sealed record AddressGeography(bool HasLadder, AddressFormat Format, PlaceNodeDto? Place = null, bool IsAddressLevel = false);
