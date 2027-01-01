namespace Mdm.Domain.Parties;

/// <summary>Asignación de una unidad de negocio que llega en un alta, con forma válida.</summary>
public sealed class AssignmentRequest : ValueObject<NewAssignment>
{
    private AssignmentRequest(NewAssignment value) : base(value)
    {
    }

    public static AssignmentRequest Create(NewAssignment value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new NewAssignmentValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}
