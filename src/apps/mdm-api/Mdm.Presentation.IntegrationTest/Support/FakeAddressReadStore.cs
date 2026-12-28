using Mdm.Application.Geography.Abstractions;
using Mdm.Application.Geography.DTOs;
using Mdm.Domain.Geography;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Ningún país declara formato ni niveles, para las pruebas sin SQL Server.</summary>
internal sealed class FakeAddressReadStore : IAddressReadStore
{
    public Task<AddressFormatDto?> GetFormatAsync(string countryCode, CancellationToken ct) => Task.FromResult<AddressFormatDto?>(null);

    public Task<AddressGeography> DescribeAsync(AddressLookup lookup, CancellationToken ct) => Task.FromResult(new AddressGeography(false, AddressFormat.Generic));
}
