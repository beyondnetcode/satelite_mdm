namespace Mdm.Domain.PartyRelationships;

/// <summary>Regla de roles de un tipo de relación, con forma válida. Que los roles existan lo dice el catálogo.</summary>
public sealed class AdmittedRoles : ValueObject<RoleRules>
{
    private AdmittedRoles(RoleRules value) : base(value)
    {
    }

    public static AdmittedRoles Create(RoleRules value) => new(value);

    public override void AddValidators()
    {
        base.AddValidators();
        ValidatorRules.Add(new RoleRulesValidator(this));
    }

    protected override IEnumerable<object> GetEqualityComponents()
    {
        yield return GetValue();
    }
}
