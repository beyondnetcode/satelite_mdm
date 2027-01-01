namespace Mdm.Application.Parties.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using Mdm.Application.Common;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common.Aop;
using Mdm.Application.Parties.Abstractions;
using Mdm.Application.Parties.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Parties;

/// <summary>P-03, y la base de las lecturas de sus partes: comparten versión.</summary>
public sealed record GetPartyQuery(Guid PartyId) : IQuery<PartyDto>;

/// <summary>C-01. <c>PartyType</c>, si llega, ya es un nombre válido.</summary>
public sealed record ListIdentifierSchemesQuery(string? CountryCode, string? PartyType, bool IncludeInactive) : IQuery<IReadOnlyList<IdentifierSchemeDto>>;

/// <summary>C-02.</summary>
public sealed record ListPartyRoleTypesQuery(string? PartyType, bool IncludeInactive) : IQuery<IReadOnlyList<PartyRoleTypeDto>>;

/// <summary>C-37. Trae también los inactivos: los necesita quien muestra una clasificación pasada.</summary>
public sealed record ListClassificationSchemesQuery : IQuery<IReadOnlyList<ClassificationSchemeDto>>;

/// <summary>Tipos de sede.</summary>
public sealed record ListEstablishmentKindsQuery(bool IncludeInactive) : IQuery<IReadOnlyList<EstablishmentKindDto>>;

/// <summary>C-26, por código.</summary>
public sealed record ListFillingSiteKindsQuery(bool IncludeInactive) : IQuery<IReadOnlyList<FillingSiteKindDto>>;

/// <summary>C-04, por nombre.</summary>
public sealed record ListRelationshipKindsQuery(bool IncludeInactive) : IQuery<IReadOnlyList<RelationshipKindDto>>;

internal sealed class GetPartyQueryHandler(IPartyReadStore store, BusinessClock clock) : IQueryHandler<GetPartyQuery, PartyDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<PartyDto>> Handle(GetPartyQuery request, CancellationToken cancellationToken)
    {
        var party = await store.GetAsync(request.PartyId, clock.Today, cancellationToken).ConfigureAwait(false);
        return party is null ? Result<PartyDto>.Failure(PartyErrors.NotFound) : Result<PartyDto>.Success(party);
    }
}

internal sealed class ListIdentifierSchemesQueryHandler(IPartyReadStore store)
    : IQueryHandler<ListIdentifierSchemesQuery, IReadOnlyList<IdentifierSchemeDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<IdentifierSchemeDto>>> Handle(ListIdentifierSchemesQuery request, CancellationToken cancellationToken)
    {
        var all = await store.ListIdentifierSchemesAsync(cancellationToken).ConfigureAwait(false);
        return Result<IReadOnlyList<IdentifierSchemeDto>>.Success([.. all.Where(s =>
            CatalogFilter.Offers(s, request.IncludeInactive)
            && (request.CountryCode is null || s.CountryCode == request.CountryCode)
            && CatalogFilter.Allows(s.AllowedPartyTypes, request.PartyType))]);
    }
}

internal sealed class ListPartyRoleTypesQueryHandler(IPartyReadStore store) : IQueryHandler<ListPartyRoleTypesQuery, IReadOnlyList<PartyRoleTypeDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<PartyRoleTypeDto>>> Handle(ListPartyRoleTypesQuery request, CancellationToken cancellationToken)
    {
        var all = await store.ListRoleTypesAsync(cancellationToken).ConfigureAwait(false);
        return Result<IReadOnlyList<PartyRoleTypeDto>>.Success([.. all.Where(r =>
            CatalogFilter.Offers(r, request.IncludeInactive) && CatalogFilter.Allows(r.AllowedPartyTypes, request.PartyType))]);
    }
}

internal sealed class ListClassificationSchemesQueryHandler(IPartyReadStore store)
    : IQueryHandler<ListClassificationSchemesQuery, IReadOnlyList<ClassificationSchemeDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<ClassificationSchemeDto>>> Handle(ListClassificationSchemesQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<ClassificationSchemeDto>>.Success(await store.ListClassificationSchemesAsync(cancellationToken).ConfigureAwait(false));
}

internal sealed class ListEstablishmentKindsQueryHandler(IPartyReadStore store)
    : IQueryHandler<ListEstablishmentKindsQuery, IReadOnlyList<EstablishmentKindDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<EstablishmentKindDto>>> Handle(ListEstablishmentKindsQuery request, CancellationToken cancellationToken)
    {
        var all = await store.ListEstablishmentKindsAsync(cancellationToken).ConfigureAwait(false);
        return Result<IReadOnlyList<EstablishmentKindDto>>.Success([.. all.Where(k => CatalogFilter.Offers(k, request.IncludeInactive))]);
    }
}

internal sealed class ListFillingSiteKindsQueryHandler(IPartyReadStore store)
    : IQueryHandler<ListFillingSiteKindsQuery, IReadOnlyList<FillingSiteKindDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<FillingSiteKindDto>>> Handle(ListFillingSiteKindsQuery request, CancellationToken cancellationToken)
    {
        var all = await store.ListFillingSiteKindsAsync(cancellationToken).ConfigureAwait(false);
        return Result<IReadOnlyList<FillingSiteKindDto>>.Success([.. all.Where(k => CatalogFilter.Offers(k, request.IncludeInactive))]);
    }
}

/// <summary>Los catálogos son cortos: se leen enteros y se filtran aquí.</summary>
internal static class CatalogFilter
{
    public static bool Offers(PartyCatalogDto item, bool includeInactive) => includeInactive || item.IsActive;

    public static bool Allows(IReadOnlyList<string> allowed, string? partyType) => partyType is null || allowed.Contains(partyType);
}

internal sealed class ListRelationshipKindsQueryHandler(IPartyReadStore store)
    : IQueryHandler<ListRelationshipKindsQuery, IReadOnlyList<RelationshipKindDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<RelationshipKindDto>>> Handle(ListRelationshipKindsQuery request, CancellationToken cancellationToken)
    {
        var kinds = await store.ListRelationshipKindsAsync(cancellationToken).ConfigureAwait(false);
        return Result<IReadOnlyList<RelationshipKindDto>>.Success([.. kinds.Where(k => request.IncludeInactive || k.IsActive)]);
    }
}
