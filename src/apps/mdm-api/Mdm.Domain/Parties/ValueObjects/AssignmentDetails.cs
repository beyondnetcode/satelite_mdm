namespace Mdm.Domain.Parties;

/// <summary>Lo editable de una asignación, con forma válida.</summary>
public sealed class AssignmentDetails : ValueObject<AssignmentTerms>
{
    private AssignmentDetails(AssignmentTerms value) : base(value)
    {
    }

    public static AssignmentDetails Create(AssignmentTerms value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new AssignmentTermsValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}
