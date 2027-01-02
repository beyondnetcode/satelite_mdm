using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Services.Abstractions;
using Mdm.Application.Services.DTOs;
using Mdm.Domain.Services;

namespace Mdm.Presentation.IntegrationTest.Support;

/// <summary>Ningún servicio: para las pruebas sin SQL Server.</summary>
internal sealed class FakeServiceReadStore : IServiceReadStore, IUsageAssignmentReadStore
{
    public Task<ServiceDto?> GetAsync(Guid id, DateOnly today, CancellationToken ct) => Task.FromResult<ServiceDto?>(null);

    public Task<ServiceRows> ListAsync(ServiceFilter filter, ServiceWindow window, CancellationToken ct) =>
        Task.FromResult(new ServiceRows([], null, window.WithTotal ? 0 : null));

    public Task<IReadOnlyList<ServiceHistoryEntryDto>?> ListHistoryAsync(Guid id, (long Before, int Take) window, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<ServiceHistoryEntryDto>?>(null);

    public Task<IReadOnlyList<UsageAssignmentDto>?> ListAsync((Guid ServiceId, UsageKind Kind) usage, AssignmentDay day, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<UsageAssignmentDto>?>(null);

    public Task<UsageAssignmentRows> SearchAsync(UsageAssignmentFilter filter, UsageAssignmentWindow window, CancellationToken ct) =>
        Task.FromResult(new UsageAssignmentRows([], null));
}
