namespace Mdm.Domain.Parties;

/// <summary>Clasificación que se asigna, con forma válida.</summary>
public sealed class ClassificationAssignment : ValueObject<NewClassification>
{
    private ClassificationAssignment(NewClassification value) : base(value)
    {
    }

    public static ClassificationAssignment Create(NewClassification value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new NewClassificationValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}
