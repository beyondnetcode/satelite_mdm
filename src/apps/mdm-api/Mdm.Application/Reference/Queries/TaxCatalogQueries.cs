namespace Mdm.Application.Reference.Queries;

using BeyondNetCode.Shell.Aop.Aspects;
using FluentValidation;
using Mdm.Application.Abstractions.Messaging;
using Mdm.Application.Common;
using Mdm.Application.Common.Aop;
using Mdm.Application.Common.Validation;
using Mdm.Application.Reference.Abstractions;
using Mdm.Application.Reference.DTOs;
using Mdm.Domain.Kernel;
using Mdm.Domain.Kernel.Validators;
using Mdm.Domain.TaxCatalogs;

/// <summary>SC-03.</summary>
public sealed record ListTaxAffectationTypesQuery(string? CountryCode = null, bool IncludeInactive = false) : IQuery<IReadOnlyList<TaxAffectationTypeDto>>;

/// <summary>SC-04.</summary>
public sealed record ListDetractionCodesQuery(string? CountryCode = null, bool IncludeInactive = false) : IQuery<IReadOnlyList<DetractionCodeDto>>;

/// <summary>SC-17.</summary>
public sealed record GetTaxAffectationTypeQuery(string CountryCode, string Code) : IQuery<TaxAffectationTypeDto>;

/// <summary>SC-22.</summary>
public sealed record GetDetractionCodeQuery(string CountryCode, string Code) : IQuery<DetractionCodeDto>;

/// <summary>SC-05.</summary>
public sealed record ListAdditionalDataProfilesQuery(bool IncludeInactive = false) : IQuery<IReadOnlyList<AdditionalDataProfileDto>>;

internal sealed class ListTaxAffectationTypesQueryValidator : AbstractValidator<ListTaxAffectationTypesQuery>
{
    public ListTaxAffectationTypesQueryValidator() => RuleFor(q => q.CountryCode).MustHold(c => c is null ? null : CountryForm.Check(c));
}

internal sealed class ListDetractionCodesQueryValidator : AbstractValidator<ListDetractionCodesQuery>
{
    public ListDetractionCodesQueryValidator() => RuleFor(q => q.CountryCode).MustHold(c => c is null ? null : CountryForm.Check(c));
}

internal sealed class ListTaxAffectationTypesQueryHandler(IReferenceReadStore store) : IQueryHandler<ListTaxAffectationTypesQuery, IReadOnlyList<TaxAffectationTypeDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<TaxAffectationTypeDto>>> Handle(ListTaxAffectationTypesQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<TaxAffectationTypeDto>>.Success(
            await store.ListTaxAffectationTypesAsync(new CountryCatalogFilter(request.CountryCode, request.IncludeInactive), cancellationToken).ConfigureAwait(false));
}

internal sealed class ListDetractionCodesQueryHandler(IReferenceReadStore store, BusinessClock clock)
    : IQueryHandler<ListDetractionCodesQuery, IReadOnlyList<DetractionCodeDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<DetractionCodeDto>>> Handle(ListDetractionCodesQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<DetractionCodeDto>>.Success(
            await store.ListDetractionCodesAsync(new CountryCatalogFilter(request.CountryCode, request.IncludeInactive), clock.Today, cancellationToken)
                .ConfigureAwait(false));
}

internal sealed class GetTaxAffectationTypeQueryHandler(IReferenceReadStore store) : IQueryHandler<GetTaxAffectationTypeQuery, TaxAffectationTypeDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<TaxAffectationTypeDto>> Handle(GetTaxAffectationTypeQuery request, CancellationToken cancellationToken)
    {
        var type = await store.GetTaxAffectationTypeAsync(request.CountryCode, request.Code, cancellationToken).ConfigureAwait(false);
        return type is null ? Result<TaxAffectationTypeDto>.Failure(TaxCatalogErrors.NotFound) : Result<TaxAffectationTypeDto>.Success(type);
    }
}

internal sealed class GetDetractionCodeQueryHandler(IReferenceReadStore store, BusinessClock clock) : IQueryHandler<GetDetractionCodeQuery, DetractionCodeDto>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<DetractionCodeDto>> Handle(GetDetractionCodeQuery request, CancellationToken cancellationToken)
    {
        var code = await store.GetDetractionCodeAsync((request.CountryCode, request.Code), clock.Today, cancellationToken).ConfigureAwait(false);
        return code is null ? Result<DetractionCodeDto>.Failure(TaxCatalogErrors.NotFound) : Result<DetractionCodeDto>.Success(code);
    }
}

internal sealed class ListAdditionalDataProfilesQueryHandler(IReferenceReadStore store)
    : IQueryHandler<ListAdditionalDataProfilesQuery, IReadOnlyList<AdditionalDataProfileDto>>
{
    [LoggerAspect(Type = typeof(IMdmLogger), LogDuration = true, LogException = true, LogArguments = [])]
    public async Task<Result<IReadOnlyList<AdditionalDataProfileDto>>> Handle(ListAdditionalDataProfilesQuery request, CancellationToken cancellationToken) =>
        Result<IReadOnlyList<AdditionalDataProfileDto>>.Success(
            await store.ListAdditionalDataProfilesAsync(request.IncludeInactive, cancellationToken).ConfigureAwait(false));
}
