namespace Mdm.Application.Reference.Queries;

using FluentValidation;
using Mdm.Application.Common;

internal sealed class ListCountriesQueryValidator : AbstractValidator<ListCountriesQuery>
{
    public const int SearchMaxLength = 100;

    /// <summary>Estados de un lugar en API-MDM-003 (<c>PlaceStatus</c>).</summary>
    private static readonly string[] Statuses = ["Active", "Inactive", "Historical"];

    public ListCountriesQueryValidator()
    {
        RuleFor(q => q.Status)
            .Must(v => v is null || Statuses.Contains(v, StringComparer.Ordinal))
            .WithMessage(ApplicationErrors.Validation.StatusInvalid);
        RuleFor(q => q.Search)
            .Must(v => v is null || v.Trim().Length <= SearchMaxLength)
            .WithMessage(ApplicationErrors.Validation.SearchTooLong);
    }
}
