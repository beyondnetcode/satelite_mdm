namespace Mdm.Application.BusinessUnits;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common.Aop;
using Mdm.Domain.BusinessUnits;
using Mdm.Domain.Kernel;

/// <summary>Una unidad de negocio (C-27 y C-36 de API-MDM-002).</summary>
public sealed record BusinessUnitDto(string Code, string Name, string? Description, bool IsActive, long Version)
{
    public required DateTimeOffset CreatedAt { get; init; }

    public required string CreatedBy { get; init; }

    public DateTimeOffset? UpdatedAt { get; init; }

    public string? UpdatedBy { get; init; }
}

/// <summary>Las unidades pedidas y la versión del catálogo entero: la suma de las de todas, también las que el filtro deja fuera.</summary>
public sealed record BusinessUnitListDto(IReadOnlyList<BusinessUnitDto> Items, long CatalogVersion);

/// <summary>Puerto de lectura del catálogo de unidades de negocio, común a todos los tenants.</summary>
public interface IBusinessUnitReadStore
{
    /// <summary>Todas, por código.</summary>
    Task<IReadOnlyList<BusinessUnitDto>> ListAsync(CancellationToken ct);

    /// <summary>Por su código exacto, activa o no; nula si no existe.</summary>
    Task<BusinessUnitDto?> GetAsync(string code, CancellationToken ct);
}

/// <summary>C-27.</summary>
public sealed record ListBusinessUnitsQuery(bool IncludeInactive = false) : IQuery<BusinessUnitListDto>;

/// <summary>C-36.</summary>
public sealed record GetBusinessUnitQuery(string Code) : IQuery<BusinessUnitDto>;

internal sealed class ListBusinessUnitsQueryHandler(IBusinessUnitReadStore store) : IQueryHandler<ListBusinessUnitsQuery, BusinessUnitListDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<BusinessUnitListDto>> Handle(ListBusinessUnitsQuery request, CancellationToken cancellationToken)
    {
        var all = await store.ListAsync(cancellationToken).ConfigureAwait(false);
        return Result<BusinessUnitListDto>.Success(new BusinessUnitListDto([.. all.Where(u => request.IncludeInactive || u.IsActive)], all.Sum(u => u.Version)));
    }
}

internal sealed class GetBusinessUnitQueryHandler(IBusinessUnitReadStore store) : IQueryHandler<GetBusinessUnitQuery, BusinessUnitDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<BusinessUnitDto>> Handle(GetBusinessUnitQuery request, CancellationToken cancellationToken)
    {
        var unit = await store.GetAsync(request.Code, cancellationToken).ConfigureAwait(false);
        return unit is null ? Result<BusinessUnitDto>.Failure(BusinessUnitErrors.NotFound) : Result<BusinessUnitDto>.Success(unit);
    }
}
