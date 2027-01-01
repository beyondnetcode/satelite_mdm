namespace Mdm.Domain.Services;

/// <summary>Asociación que se añade, con forma válida. Si la empresa opera esa unidad lo dice Socios.</summary>
public sealed class UsageAssignmentTerms : ValueObject<NewUsageAssignment>
{
    private UsageAssignmentTerms(NewUsageAssignment value) : base(value)
    {
    }

    public static UsageAssignmentTerms Create(NewUsageAssignment value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new NewUsageAssignmentValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}
