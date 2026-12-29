namespace Mdm.Domain.Parties;

/// <summary>
/// Qué socio de negocio es la propia empresa del tenant (D-080). Como mucho uno, y puede no haber ninguno.
///
/// <para><b>No es el dueño.</b> El <c>TenantId</c> de una Party dice qué tenant la registró; esto, cuál de ellas es él.</para>
///
/// <para><b>Se comprueba al vincular.</b> Si después el socio se suspende o termina su rol, el vínculo se conserva y la lectura avisa
/// (<see cref="Party.IsCurrentCompany"/>): cambiar un rol no falla ni borra nada por su causa.</para>
/// </summary>
public sealed class TenantCompany
{
    private readonly AuditValueObject _audit;

    private TenantCompany(Guid partyId, long version, AuditValueObject audit)
    {
        PartyId = partyId;
        Version = version;
        PersistedVersion = version;
        _audit = audit;
    }

    public Guid PartyId { get; private set; }

    public long Version { get; private set; }

    /// <summary>Versión con la que se leyó: el valor esperado de la concurrencia optimista.</summary>
    public long PersistedVersion { get; }

    public AuditProps Audit => _audit.GetValue();

    public static TenantCompany Load(Guid partyId, long version, AuditProps audit) => new(partyId, version, AuditValueObject.Load(audit));

    /// <summary>Primer vínculo del tenant, en la versión 1.</summary>
    public static Result<TenantCompany> Link(Party? party, DateOnly day, ActorId actor)
    {
        ArgumentNullException.ThrowIfNull(actor);
        return Check(party, day) is { } error
            ? Result<TenantCompany>.Failure(error)
            : Result<TenantCompany>.Success(new TenantCompany(party!.PartyId, 1, AuditValueObject.Create(actor.GetValue())));
    }

    /// <summary>Cambia de empresa. Pedir la que ya tiene también se comprueba.</summary>
    public Result Change(Party? party, DateOnly day, ActorId actor)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if (Check(party, day) is { } error)
        {
            return Result.Failure(error);
        }

        PartyId = party!.PartyId;
        Version++;
        _audit.Update(actor.GetValue());
        return Result.Success();
    }

    private static string? Check(Party? party, DateOnly day)
    {
        if (party is null)
        {
            return PartyErrors.TenantCompanyPartyNotFound;
        }

        return party.IsCurrentCompany(day) ? null : PartyErrors.TenantCompanyPartyNotEligible;
    }
}
