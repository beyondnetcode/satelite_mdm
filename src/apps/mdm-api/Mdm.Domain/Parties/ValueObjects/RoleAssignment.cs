namespace Mdm.Domain.Parties;

/// <summary>Rol que se asigna, con forma válida. Si la Party lo admite lo dicen el catálogo y sus otros roles.</summary>
public sealed class RoleAssignment : ValueObject<NewRole>
{
    private RoleAssignment(NewRole value) : base(value)
    {
    }

    public static RoleAssignment Create(NewRole value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new NewRoleValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}
